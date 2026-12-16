import type { Request, Response } from "express";
import mongoose, { type ClientSession } from "mongoose";
import { randomUUID } from "node:crypto";
import Booking from "../models/booking";
import Activity from "../models/activity";
import { invalidRoomIds } from "../config/roomInventory";
import { businessDateKey } from "../helpers/businessDateHelpers";
import { bookingRevisionPredicate } from "../services/bookingConcurrency";
import { buildBlockingRoomConflictQuery } from "../services/roomBookingAvailability";
import { findActiveRoomBlockConflict } from "../services/roomBlockAvailability";
import { RoomMutationConflictError, withRoomMutationLocks } from "../services/roomMutationLocks";
import { planRoomSwaps, swapBounds, SwapConflict, swapOptions, type SwapInput } from "../services/roomSwapPlan";

async function load(input: SwapInput, session?: ClientSession) {
  const today = businessDateKey(new Date());
  const { entire } = swapBounds(input, today);
  const ids = [input.source, input.target];
  if (invalidRoomIds(ids).length) throw new SwapConflict();
  const records = await Booking.find(buildBlockingRoomConflictQuery(ids, entire.from, entire.to))
    .select("bookingId revision status voided checkIn checkOut roomStays name")
    .session(session ?? null).lean();
  const plan = planRoomSwaps(input, records, today);
  for (const key of ["partial", "full"] as const) {
    const candidate = plan[key];
    if (!candidate) continue;
    const ranges = candidate.changes.flatMap(c => c.legs.map(l => ({
      roomIds: [l.newRoom], from: l.from, to: l.to,
    })));
    if (await findActiveRoomBlockConflict(ranges, session)) plan[key] = null;
  }
  return { ...swapOptions(plan), earliest: plan.earliest, end: plan.end, inHouse: plan.inHouse };
}

const failure = (res: Response, err: unknown) => {
  if (err instanceof SwapConflict || err instanceof RoomMutationConflictError) {
    return res.status(409).json({ error: "ROOM_SWAP_CONFLICT",
      message: err instanceof SwapConflict ? err.message : "ห้องกำลังถูกแก้ไข กรุณาลองใหม่" });
  }
  return res.status(500).json({ message: "ไม่สามารถสลับเตียงได้ กรุณาตรวจสอบปฏิทิน" });
};

export async function previewRoomSwap(req: Request, res: Response) {
  try {
    const { options, ...info } = await load(req.body);
    return res.json({ ...info, options: options.map(o => o.option) });
  } catch (err) {
    return failure(res, err);
  }
}

export async function saveRoomSwap(req: Request, res: Response) {
  try {
    const input: SwapInput = req.body;
    const token = req.body?.token;
    if (typeof token !== "string" || !req.user?.username) throw new SwapConflict();
    const staffUsername = req.user.username;
    const preview = (await load(input)).options.find(o => o.option.token === token);
    if (!preview) throw new SwapConflict();
    const lock = { roomIds: [input.source, input.target], from: preview.option.from, to: preview.option.to };
    const swapId = randomUUID();
    await withRoomMutationLocks([lock], () => mongoose.connection.transaction(async session => {
      // Recompute every leg inside the transaction. A change to any participant
      // invalidates the confirmation, including a third booking on either row.
      const selected = (await load(input, session)).options.find(o => o.option.token === token);
      if (!selected) throw new SwapConflict();
      const bookingIds = selected.changes.map(c => c.bookingId);
      for (const change of selected.changes) {
        const { bookingId, revision, before, after, status } = change;
        const result = await Booking.updateOne({
          bookingId, status, voided: { $ne: true }, ...bookingRevisionPredicate(revision),
        }, { $set: { roomStays: change.stored }, $inc: { revision: 1 } }, { session, runValidators: true });
        if (result.modifiedCount !== 1) throw new SwapConflict();
        await new Activity({
          staffUsername, bookingId, action: "MANAGE_ROOM_STAYS",
          details: {
            summary: { swapId, bookingIds, mode: selected.option.mode, beforeRoomStays: before, afterRoomStays: after },
            changes: { roomStays: { before, after } },
          },
        }).save({ session });
      }
    }));
    return res.json({ swapId });
  } catch (err) {
    return failure(res, err);
  }
}
