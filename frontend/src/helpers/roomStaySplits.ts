type Stay = { from: string; to: string };

const shiftDay = (day: string, offset: number) => {
  const date = new Date(day);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};

// Both date fields at a room change represent the same boundary. A blank
// draft date is editable, but a boundary ending a past stay is fixed.
export const roomChangeBounds = (
  stays: Stay[],
  index: number,
  lockedThrough?: string,
) => {
  const before = stays[index - 1];
  const after = stays[index];
  if (
    !before ||
    !after ||
    (lockedThrough && before.to && before.to <= lockedThrough)
  ) {
    return { disabled: true };
  }
  // Reserve one night per period even when several move dates are blank.
  let left = index - 1;
  let right = index;
  while (left > 0 && !stays[left].from) left--;
  while (right < stays.length - 1 && !stays[right].to) right++;
  const first = stays[left].from;
  const min = shiftDay(
    lockedThrough && first < lockedThrough ? lockedThrough : first,
    index - left,
  );
  const max = shiftDay(stays[right].to, index - right - 1);
  return { disabled: min > max, min, max };
};

export const splitLastStay = <T extends Stay>(stays: T[], next: T) => {
  if (!stays.length) return [next];
  return [
    ...stays.slice(0, -1),
    { ...stays[stays.length - 1], to: "" },
    { ...next, from: "", to: stays[stays.length - 1].to },
  ];
};

export const setRoomChangeDate = <T extends Stay>(
  stays: T[],
  index: number,
  date: string,
) =>
  stays.map((stay, position) => {
    if (position === index - 1) return { ...stay, to: date };
    if (position === index) return { ...stay, from: date };
    return stay;
  });
