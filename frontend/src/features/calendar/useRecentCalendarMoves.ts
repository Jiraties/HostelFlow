import { useCallback, useMemo, useState } from "react";
import type { SavedMoves } from "../../helpers/calendarSwap";
import { formatCompactRoomNames } from "../../helpers/roomStayHelpers";

export type RecentCalendarMove = {
  bookingId: string;
  name: string;
  fromRooms: string;
  toRooms: string;
  movedAt: number;
};

type SavedMoveWithOptionalName = SavedMoves[number] & { name?: string };

export function applySavedMovesToRecent(
  previous: RecentCalendarMove[],
  saved: SavedMoveWithOptionalName[],
  resolveName: (bookingId: string) => string | undefined,
  now = Date.now(),
): RecentCalendarMove[] {
  if (!saved.length) return previous;

  let next = [...previous];

  for (const entry of saved) {
    if (!entry.legs.length) continue;

    const oldRoomIds = [...new Set(entry.legs.map((leg) => leg.oldRoom).filter(Boolean))];
    const newRoomIds = [...new Set(entry.legs.map((leg) => leg.newRoom).filter(Boolean))];
    if (!oldRoomIds.length || !newRoomIds.length) continue;

    const fromRooms = formatCompactRoomNames(oldRoomIds);
    const toRooms = formatCompactRoomNames(newRoomIds);
    if (!fromRooms || !toRooms || fromRooms === toRooms) continue;

    const existingIndex = next.findIndex((item) => item.bookingId === entry.bookingId);
    const existing = existingIndex >= 0 ? next[existingIndex] : undefined;
    const name = entry.name || resolveName(entry.bookingId) || existing?.name || "การจอง";

    if (existing) {
      next.splice(existingIndex, 1);
      // Moving a booking back to its original session room (e.g. Undo) clears it.
      if (toRooms === existing.fromRooms) continue;
      next = [
        {
          bookingId: entry.bookingId,
          name,
          fromRooms: existing.fromRooms,
          toRooms,
          movedAt: now,
        },
        ...next,
      ];
    } else {
      next = [
        {
          bookingId: entry.bookingId,
          name,
          fromRooms,
          toRooms,
          movedAt: now,
        },
        ...next,
      ];
    }
  }

  return next;
}

export function useRecentCalendarMoves() {
  const [recentMoves, setRecentMoves] = useState<RecentCalendarMove[]>([]);
  const [highlightMoves, setHighlightMoves] = useState(true);

  const recordMoves = useCallback(
    (
      saved: SavedMoveWithOptionalName[] | undefined,
      resolveName: (bookingId: string) => string | undefined,
    ) => {
      if (!saved?.length) return;
      setRecentMoves((previous) =>
        applySavedMovesToRecent(previous, saved, resolveName),
      );
    },
    [],
  );

  const clearMoves = useCallback(() => {
    setRecentMoves([]);
  }, []);

  const recentMoveMap = useMemo(
    () => new Map(recentMoves.map((item) => [item.bookingId, item])),
    [recentMoves],
  );

  return {
    recentMoves,
    recentMoveMap,
    highlightMoves,
    setHighlightMoves,
    recordMoves,
    clearMoves,
  };
}
