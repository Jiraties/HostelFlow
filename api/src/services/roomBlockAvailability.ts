import type { ClientSession } from "mongoose";
import RoomBlock from "../models/roomBlock";
import { getRoomStayRoomIds } from "../helpers/roomStayHelpers";
import { assignmentOverlapCandidates, assignmentRangesOverlap } from "../helpers/businessDateHelpers";

export type RoomRange = {
  roomId?: string;
  roomIds?: string[];
  from: string | Date;
  to: string | Date;
};

const activeRoomBlockQuery = (ranges: RoomRange[]) => ({
  releasedAt: { $exists: false },
  $or: ranges.map((range) => {
    const roomIds = getRoomStayRoomIds(range);
    return {
      $and: [
        {
          $or: [
            { roomIds: { $in: roomIds } },
            { roomId: { $in: roomIds } },
          ],
        },
        assignmentOverlapCandidates(range),
      ],
    };
  }),
});

export const findActiveRoomBlockConflict = async (
  ranges: RoomRange[],
  session?: ClientSession,
) => {
  if (!ranges.length) return null;
  const query = RoomBlock.find(activeRoomBlockQuery(ranges)).lean();
  if (session) query.session(session);
  const blocks = await query;
  return blocks.find((block) =>
    ranges.some((range) =>
      assignmentRangesOverlap(block, range) &&
      getRoomStayRoomIds(block).some((id) => getRoomStayRoomIds(range).includes(id)),
    ),
  ) ?? null;
};

export const getActiveBlockedRoomIds = async (from: Date, to: Date) => {
  const blocks = await RoomBlock.find({
    releasedAt: { $exists: false },
    ...assignmentOverlapCandidates({ from, to }),
  })
    .select("roomId roomIds from to")
    .lean();

  return Array.from(
    new Set(blocks
      .filter((block) => assignmentRangesOverlap(block, { from, to }))
      .flatMap(getRoomStayRoomIds)),
  );
};
