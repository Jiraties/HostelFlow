/** Business dates always use Asia/Bangkok, independently of the server timezone. */
export const BUSINESS_DAY_MS = 86400000;
const BANGKOK_OFFSET_MS = 7 * 3600000;

export const businessDateKey = (date: Date) =>
  new Date(date.getTime() + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);

export const businessDateStart = (date: Date) =>
  new Date(`${businessDateKey(date)}T00:00:00+07:00`);

// Room assignments have been stored at both UTC and Bangkok midnight.
export const assignmentBoundary = (value: string | Date) => {
  const date = new Date(value);
  return date.getTime() % BUSINESS_DAY_MS === 0 ? businessDateStart(date) : date;
};

type AssignmentRange = { from: string | Date; to: string | Date };

export const assignmentRangesOverlap = (left: AssignmentRange, right: AssignmentRange) =>
  assignmentBoundary(left.from) < assignmentBoundary(right.to) &&
  assignmentBoundary(left.to) > assignmentBoundary(right.from);

// Include raw UTC-midnight candidates and check the normalized range after reading.
export const assignmentOverlapCandidates = ({ from, to }: AssignmentRange) => ({
  from: { $lt: new Date(assignmentBoundary(to).getTime() + BANGKOK_OFFSET_MS) },
  to: { $gt: assignmentBoundary(from) },
});

export const isValidBusinessDateKey = (value: string) => {
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (year < 1900 || year > 9998) return false;
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
};

export const businessDateRangeBounds = (startDate: string, endDate: string) => {
  if (!isValidBusinessDateKey(startDate) || !isValidBusinessDateKey(endDate)) return null;
  if (startDate > endDate) return null;
  const start = new Date(`${startDate}T00:00:00+07:00`);
  const end = new Date(new Date(`${endDate}T00:00:00+07:00`).getTime() + BUSINESS_DAY_MS);
  const days = Math.round((end.getTime() - start.getTime()) / BUSINESS_DAY_MS);
  return { start, end, days };
};

export const businessMonthBounds = (month: string) => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
  const [year, number] = month.split("-").map(Number);
  if (year < 1900 || year > 9998) return null;
  return {
    start: new Date(Date.UTC(year, number - 1, 1) - BANGKOK_OFFSET_MS),
    end: new Date(Date.UTC(year, number, 1) - BANGKOK_OFFSET_MS),
  };
};

export const businessMonthDateRange = (month: string) => {
  const bounds = businessMonthBounds(month);
  if (!bounds) return null;
  return {
    startDate: `${month}-01`,
    endDate: businessDateKey(new Date(bounds.end.getTime() - BUSINESS_DAY_MS)),
  };
};

export const shiftBusinessMonth = (month: string, offset: number) => {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + offset, 1)).toISOString().slice(0, 7);
};

export const shiftBusinessDateKey = (dateKey: string, days: number) => {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
};

export const shiftBusinessDateYears = (dateKey: string, years: number) => {
  const [year, month, day] = dateKey.split("-").map(Number);
  const targetYear = year + years;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, month, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);
  return new Date(Date.UTC(targetYear, month - 1, clampedDay)).toISOString().slice(0, 10);
};

/** Returns number of full calendar months if startDate is the 1st and endDate is the last day of its month; otherwise null. */
export const fullCalendarMonthSpan = (startDate: string, endDate: string): number | null => {
  if (!startDate.endsWith("-01")) return null;
  const endMonthRange = businessMonthDateRange(endDate.slice(0, 7));
  if (!endMonthRange || endMonthRange.endDate !== endDate) return null;
  const [sy, sm] = startDate.slice(0, 7).split("-").map(Number);
  const [ey, em] = endDate.slice(0, 7).split("-").map(Number);
  const span = (ey - sy) * 12 + (em - sm) + 1;
  return span >= 1 ? span : null;
};
