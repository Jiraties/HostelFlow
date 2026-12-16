import { bangkokStayDate } from "./checkoutNights.ts";
import type { MovePeriod } from "./calendarRoomMove";

type Range = { from: string | Date; to: string | Date };

// Hit-test the original calendar, even while the preview has exchanged the bars.
// A free night or block must never select a different guest further along the row.
export function swapTargetAt<T extends Range & { bookingId: string; move?: MovePeriod }>(
  row: { bookings: T[]; blocks?: Range[] }, sourceId: string,
  earliest: string, end: string, date: string | undefined,
) {
  if (!date || date < earliest || date >= end) return;
  const covers = (range: Range) =>
    bangkokStayDate(range.from) <= date && date < bangkokStayDate(range.to);
  if (row.blocks?.some(covers)) return;
  const occupants = row.bookings.filter(covers);
  const hit = occupants[0];
  if (occupants.length === 1 && hit.bookingId !== sourceId && hit.move &&
      hit.move.from <= date && date < hit.move.to) return hit;
}

export type SwapLeg = { oldRoom: string; newRoom: string; from: string; to: string };
export type SwapOption = {
  token: string;
  mode: "overlap" | "entire";
  from: string;
  to: string;
  people: {
    bookingId: string;
    name: string;
    status: string;
    legs: SwapLeg[];
    newMoves: string[];
  }[];
};
export type SwapChoices = {
  earliest: string;
  end: string;
  inHouse: boolean;
  recommended: SwapOption["mode"] | null;
  options: SwapOption[];
};

// Split each display slice independently so an extension retains its source color.
export function projectSwapBar(
  roomId: string, bar: { from: Date | string; to: Date | string }, legs: SwapLeg[],
) {
  const from = bangkokStayDate(bar.from);
  const to = bangkokStayDate(bar.to);
  const result: { roomId: string; from: string; to: string; changed: boolean }[] = [];
  let cursor = from;
  for (const leg of legs) {
    if (leg.oldRoom !== roomId || leg.to <= from || leg.from >= to) continue;
    if (cursor < leg.from) result.push({ roomId, from: cursor, to: leg.from, changed: false });
    cursor = leg.to < to ? leg.to : to;
    result.push({ roomId: leg.newRoom, from: leg.from > from ? leg.from : from, to: cursor, changed: true });
  }
  if (cursor < to) result.push({ roomId, from: cursor, to, changed: false });
  return result;
}
