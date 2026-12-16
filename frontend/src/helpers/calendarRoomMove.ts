import { bangkokStayDate } from "./checkoutNights.ts";
import { getRoomStayRoomIds, wholeRoomGroups } from "./roomStayHelpers.ts";
import type { booking, roomStay } from "../types/bookingTypes";

export type MovePeriod = { from: string; to: string; revision: number };
export type RoomMove = MovePeriod & {
  bookingId: string;
  source: string;
  target: string;
  earliest: string;
  swap?: MovePeriod & { bookingId: string };
};
export type MoveRoom = {
  roomId: string;
  category: "private" | "dorm";
  capacity: number;
};

const sameRooms = (a: string[], b: string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

// Only bypass review when the bar represents the entire booking and the
// destination can be assessed for every night in the displayed month.
export function canMoveImmediately(
  bar: { singleAssignment?: boolean; status: string; from: string | Date; to: string | Date },
  move: RoomMove, source: MoveRoom, target: MoveRoom, conflict: boolean,
) {
  return bar.singleAssignment === true && bar.status === "booked" &&
    !move.swap && !conflict && move.source !== move.target &&
    source.category === target.category && source.capacity === target.capacity &&
    move.earliest === move.from && bangkokStayDate(bar.from) === move.from &&
    bangkokStayDate(bar.to) === move.to &&
    move.from.slice(0, 7) === new Date(Date.parse(move.to) - 86400000).toISOString().slice(0, 7);
}

// Only offer a group translation when the physical rows form a contiguous
// block on both sides. The grabbed row stays directly under the pointer.
export function groupDestination(
  rooms: MoveRoom[], ids: string[], move: RoomMove, gridRows: number[],
) {
  const indexes = ids.map((id) => rooms.findIndex((r) => r.roomId === id));
  const start = Math.min(...indexes);
  if (start < 0 || Math.max(...indexes) - start !== ids.length - 1) return null;
  const source = rooms.findIndex((r) => r.roomId === move.source);
  const target = rooms.findIndex((r) => r.roomId === move.target);
  if (target < 0 || !indexes.includes(source)) return null;
  const offset = target - source;
  if (start + offset < 0) return null;
  // The grid inserts separator rows between different room types.
  const contiguous = (first: number) =>
    gridRows[first + ids.length - 1] - gridRows[first] === ids.length - 1;
  if (!contiguous(start) || !contiguous(start + offset)) return null;
  const targets = rooms.slice(start + offset, start + offset + ids.length);
  if (targets.length !== ids.length || targets.some((r) =>
    r.category !== targets[0].category || r.capacity !== targets[0].capacity
  )) return null;
  return targets.map((room) => room.roomId);
}

export function readMoveStays(record: booking, move: RoomMove) {
  if (record.bookingId !== move.bookingId || record.voided ||
      !["booked", "checkedIn"].includes(record.status) ||
      (record.revision ?? 0) !== move.revision) return null;
  const stays = record.roomStays.map((stay) => ({
    from: bangkokStayDate(stay.from),
    to: bangkokStayDate(stay.to),
    roomIds: getRoomStayRoomIds(stay),
  })).sort((a, b) => a.from.localeCompare(b.from));
  if (!stays.length || stays[0].from !== bangkokStayDate(record.checkIn) ||
      stays[stays.length - 1].to !== bangkokStayDate(record.checkOut) ||
      stays.some((s, i) => !s.roomIds.length || s.from >= s.to ||
        (i > 0 && stays[i - 1].to !== s.from))) return null;
  const selected = stays.find((s) =>
    s.from === move.from && s.to === move.to && s.roomIds.includes(move.source));
  if (!selected || selected.roomIds.includes(move.target)) return null;
  const wholeRoom = wholeRoomGroups.some((group) =>
    group.roomIds.includes(move.source) && group.roomIds.every((id) => selected.roomIds.includes(id)));
  return { stays, selected, wholeRoom };
}

export function applyRoomMove(
  stays: roomStay[], move: RoomMove, effective: string, destination: string[],
) {
  const index = stays.findIndex((s) => s.from === move.from && s.to === move.to);
  const original = stays[index];
  if (!original?.roomIds.includes(move.source) || !destination.includes(move.target) ||
      sameRooms(original.roomIds, destination) ||
      new Set(destination).size !== original.roomIds.length ||
      destination.length !== original.roomIds.length ||
      effective < move.earliest || effective < original.from || effective >= original.to) return null;

  const before = stays.slice(0, index);
  const after = stays.slice(index + 1);
  if (effective > original.from) before.push({ ...original, to: effective });
  const moved = { from: effective, to: original.to, roomIds: destination };
  // Merge only neighbours of this edit, leaving unrelated splits untouched.
  const previous = before[before.length - 1];
  if (previous && sameRooms(previous.roomIds, destination)) {
    moved.from = previous.from;
    before.pop();
  }
  if (after.length && sameRooms(after[0].roomIds, destination)) {
    moved.to = after[0].to;
    after.shift();
  }
  return [...before, moved, ...after];
}

export function getImmovableReason(
  record: { status: booking["status"]; to: string | Date; move?: MovePeriod },
  monthEndKey: string,
  businessDay: string,
): string | null {
  if (record.status === "checkedOut") return "ย้ายห้องไม่ได้ (เช็คเอาท์แล้ว)";
  if (record.status === "cancelled") return "ย้ายห้องไม่ได้ (ยกเลิกแล้ว)";
  if (record.status === "noShow") return "ย้ายห้องไม่ได้ (No-show)";
  if (
    !record.move ||
    monthEndKey <= businessDay ||
    record.move.to <= businessDay ||
    bangkokStayDate(record.to) <= businessDay
  ) {
    return "ย้ายห้องไม่ได้ (เลยช่วงเข้าพักแล้ว)";
  }
  return null;
}
