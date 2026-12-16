import { createHash } from "node:crypto";
import { businessDateKey, isValidBusinessDateKey } from "../helpers/businessDateHelpers";
import { getRoomStayRoomIds } from "../helpers/roomStayHelpers";
import type { booking } from "../models/booking";

type Period = { from: string; to: string };
type Selection = Period & { bookingId: string; revision: number };
export type SwapInput = Selection & {
  source: string; target: string; swap: Selection; effective?: string;
};
type RecordData = Pick<booking, "bookingId" | "name" | "revision" | "status" | "voided" | "checkIn" | "checkOut" | "roomStays">;
type Stay = Period & { roomIds: string[] };
const later = (a: string, b: string) => a > b ? a : b;
const earlier = (a: string, b: string) => a < b ? a : b;
const day = (value: Date) => businessDateKey(new Date(value));
const overlaps = (a: Period, b: Period) => a.from < b.to && b.from < a.to;
const sameRooms = (a: Stay, b: Stay) =>
  a.roomIds.length === b.roomIds.length && a.roomIds.every(id => b.roomIds.includes(id));

export class SwapConflict extends Error {
  constructor(message = "ข้อมูลห้องเปลี่ยนไป กรุณาตรวจสอบปฏิทินแล้วลองใหม่") {
    super(message);
  }
}

export function swapBounds(input: SwapInput, today: string) {
  const valid = (v: Selection) => v && typeof v.bookingId === "string" && !!v.bookingId &&
    Number.isSafeInteger(v.revision) && v.revision >= 0 &&
    typeof v.from === "string" && typeof v.to === "string" &&
    isValidBusinessDateKey(v.from) && isValidBusinessDateKey(v.to) && v.from < v.to;
  if (!valid(input) || !valid(input.swap) || input.bookingId === input.swap.bookingId ||
      input.source === input.target || typeof input.source !== "string" || typeof input.target !== "string") {
    throw new SwapConflict();
  }
  const earliest = later(today, later(input.from, input.swap.from));
  const end = earlier(input.to, input.swap.to);
  if (earliest >= end || (input.effective !== undefined &&
      (typeof input.effective !== "string" || !isValidBusinessDateKey(input.effective) || input.effective < earliest || input.effective >= end))) {
    throw new SwapConflict("ไม่มีคืนที่สลับเตียงได้ในช่วงนี้");
  }
  const overlap = { from: input.effective ?? earliest, to: end };
  const entire = {
    from: input.effective ?? later(today, earlier(input.from, input.swap.from)),
    to: later(input.to, input.swap.to),
  };
  return { earliest, overlap, entire };
}

// Both rows are exchanged over the same half-open interval. This preserves
// nightly inventory even at full occupancy, without a temporary vacant bed.
export function planRoomSwaps(input: SwapInput, records: RecordData[], today: string) {
  const { earliest, overlap, entire } = swapBounds(input, today);
  const { source, target, swap } = input;
  const normalized = records.map(record => ({
    record,
    stays: record.roomStays.map(s => ({
      from: day(s.from), to: day(s.to), roomIds: getRoomStayRoomIds(s),
    })).sort((a, b) => a.from.localeCompare(b.from)),
  }));
  const selected = [input, swap].map((pick, index) => {
    const item = normalized.find(r => r.record.bookingId === pick.bookingId);
    const stay = item?.stays.find(s => s.from === pick.from && s.to === pick.to &&
      s.roomIds.includes(index ? target : source));
    if (!item || !stay || (item.record.revision ?? 0) !== pick.revision) throw new SwapConflict();
    return { ...item, stay };
  });
  const inHouse = selected.some(s => s.record.status === "checkedIn");
  if (input.effective && !inHouse) throw new SwapConflict();
  if (inHouse) entire.from = overlap.from;

  function build(range: Period) {
    const changes = [];
    for (const { record, stays } of normalized) {
      const touched = stays.filter(s => overlaps(s, range) &&
        (s.roomIds.includes(source) || s.roomIds.includes(target)));
      if (!touched.length) continue;
      const primary = selected.find(s => s.record === record);
      // A wider exchange can relocate another reservation only as a whole.
      // Never hand one of the selected guests' bed changes to a bystander.
      if (!primary && (stays.length !== 1 || stays[0].from < range.from || stays[0].to > range.to)) {
        return null;
      }
      // Do not implicitly change another scheduled period of a selected guest.
      if (record.voided || (record.status !== "booked" && !(primary && record.status === "checkedIn")) ||
          (primary && touched.some(s => s !== primary.stay)) ||
          stays[0].from !== day(record.checkIn) || stays[stays.length - 1].to !== day(record.checkOut) ||
          stays.some((s, i) => !s.roomIds.length || s.from >= s.to || (i && stays[i - 1].to !== s.from))) return null;

      const parts: Stay[] = [];
      const legs = [];
      for (const s of stays) {
        if (!touched.includes(s)) { parts.push(s); continue; }
        if (s.roomIds.includes(source) && s.roomIds.includes(target)) return null;
        const from = later(range.from, s.from);
        const to = earlier(range.to, s.to);
        const oldRoom = s.roomIds.includes(source) ? source : target;
        const newRoom = oldRoom === source ? target : source;
        if (s.from < from) parts.push({ ...s, to: from });
        parts.push({ from, to, roomIds: s.roomIds.map(id => id === oldRoom ? newRoom : id) });
        if (to < s.to) parts.push({ ...s, from: to });
        legs.push({ from, to, oldRoom, newRoom });
      }
      const after: Stay[] = [];
      for (const part of parts) {
        const last = after[after.length - 1];
        if (last && sameRooms(last, part) && part.from >= range.from && part.from <= range.to) {
          after[after.length - 1] = { ...last, to: part.to };
        } else after.push(part);
      }
      if (after.length > 5 && after.length > stays.length) return null;
      const boundaries = (list: Stay[]) => list.filter((s, i) =>
        i && !sameRooms(s, list[i - 1]) && s.from >= today).map(s => s.from);
      const beforeDates = boundaries(stays);
      const afterDates = boundaries(after);
      // Keep subdocument IDs and original midnight formats for existing boundaries.
      const stored = after.map(part => {
        const start = record.roomStays.find(s => day(s.from) === part.from);
        const end = record.roomStays.find(s => day(s.to) === part.to);
        if (start && start === end && sameRooms(part, { ...part, roomIds: getRoomStayRoomIds(start) })) return start;
        return {
          ...part,
          from: start?.from ?? new Date(part.from + "T00:00:00+07:00"),
          to: end?.to ?? new Date(part.to + "T00:00:00+07:00"),
        };
      });
      changes.push({
        stored,
        bookingId: record.bookingId, name: record.name, revision: record.revision ?? 0,
        status: record.status, before: stays, after, legs,
        newMoves: afterDates.filter(d => !beforeDates.includes(d) && d > today),
        moveCount: afterDates.length - beforeDates.length,
      });
    }
    const order = (id: string) => id === input.bookingId ? 0 : id === swap.bookingId ? 1 : 2;
    changes.sort((a, b) => order(a.bookingId) - order(b.bookingId) ||
      a.legs[0].from.localeCompare(b.legs[0].from) || a.bookingId.localeCompare(b.bookingId));
    const legs = changes.flatMap(c => c.legs);
    if (changes.length < 2 || legs.some((a, i) => legs.slice(i+1).some(b =>
      a.newRoom === b.newRoom && overlaps(a, b)))) return null;
    const mode = range === overlap ? "overlap" : "entire";
    const token = createHash("sha256").update(JSON.stringify({ mode, changes })).digest("hex");
    return {
      changes,
      option: {
        ...range, mode, token,
        people: changes.map(({ bookingId, name, status, legs, newMoves }) =>
          ({ bookingId, name, status, legs, newMoves })),
      },
      count: changes.reduce((sum, c) => sum + c.moveCount, 0),
    };
  }

  const partial = build(overlap);
  const full = build(entire);
  return { earliest, end: overlap.to, inHouse, partial, full };
}

export function swapOptions(plan: ReturnType<typeof planRoomSwaps>) {
  const { partial, full } = plan;
  // A direct exchange can still work when splitting would exceed the stay limit.
  if (full?.changes.length === 2 && (!partial || full.count <= partial.count)) {
    return { options: [full], recommended: null };
  }
  if (!partial || partial.changes.length !== 2) throw new SwapConflict("สลับเตียงในช่วงนี้ไม่ได้ กรุณาตรวจสอบช่วงพักและห้องที่ถูกบล็อก");
  // Keep the picked pair first. Involve anyone else only by explicit choice
  // and only when that actually removes a transfer for the selected pair.
  if (full && full.count < partial.count) {
    return { options: [partial, full], recommended: "entire" };
  }
  return { options: [partial], recommended: null };
}
