import {
  BUSINESS_DAY_MS,
  businessDateKey,
  businessDateRangeBounds,
  businessMonthBounds,
  businessMonthDateRange,
  fullCalendarMonthSpan,
  isValidBusinessDateKey,
  shiftBusinessDateKey,
  shiftBusinessDateYears,
  shiftBusinessMonth,
} from "./businessDateHelpers";

export const MAX_ANALYTICS_RANGE_DAYS = 366;

export type AnalyticsPreset =
  | "this_month"
  | "last_month"
  | "last_3m"
  | "last_6m"
  | "last_12m"
  | "ytd"
  | "custom"
  // Legacy preset aliases kept for backwards compatibility
  | "month"
  | "3m"
  | "6m"
  | "12m";

export type AnalyticsCompareMode = "previous" | "yoy" | "none";

export type AnalyticsPeriodInput = {
  startDate?: string;
  endDate?: string;
  month?: string;
  preset?: AnalyticsPreset;
  compare?: AnalyticsCompareMode;
  /** When true (default for new flexible queries), caps historical period at latestCompletedDay (yesterday in Bangkok). */
  enforceHistoricalCutoff?: boolean;
};

export type ResolvedAnalyticsPeriod = {
  preset: string;
  today: string;
  latestCompletedDay: string;
  requestedStartDate: string;
  requestedEndDate: string;
  requestedStart: Date;
  requestedEnd: Date;
  requestedDays: number;
  /** Historical completed window (capped at latestCompletedDay when enforceHistoricalCutoff is true). */
  hasCompletedDays: boolean;
  isCappedAtCompletedDay: boolean;
  startDate: string;
  endDate: string;
  start: Date;
  end: Date;
  days: number;
  /** Future / in-progress portion of the requested range (today..requestedEndDate). */
  hasFuturePortion: boolean;
  futureStartDate: string | null;
  futureEndDate: string | null;
  futureStart: Date | null;
  futureEnd: Date | null;
  futureDays: number;
  /** Comparison window aligned to the effective historical window. */
  compare: AnalyticsCompareMode;
  previousStartDate: string | null;
  previousEndDate: string | null;
  previousStart: Date | null;
  previousEnd: Date | null;
  previousDays: number;
  /** True when viewing the active calendar month (unified full-month actuals + on-the-books). */
  isCurrentMonth: boolean;
  /** Legacy fields kept for backwards compatibility. */
  month: string;
  previousMonth: string;
  nextMonth: string;
  nextMonthBounds: { start: Date; end: Date };
  /** Always anchored to today (Asia/Bangkok) for live Forward Outlook. */
  liveCurrentMonth: string;
  liveOutlookEnd: Date;
  legacyOutlookEnd: Date;
};

export const ALLOWED_ANALYTICS_PRESETS = new Set<string>([
  "this_month",
  "last_month",
  "last_3m",
  "last_6m",
  "last_12m",
  "ytd",
  "custom",
  "month",
  "3m",
  "6m",
  "12m",
]);

export const latestCompletedBusinessDay = (now = new Date()) => {
  const today = businessDateKey(now);
  return {
    today,
    latestCompletedDay: shiftBusinessDateKey(today, -1),
  };
};

export const latestCompletedBusinessMonth = (now = new Date()) => {
  const today = businessDateKey(now);
  return shiftBusinessMonth(today.slice(0, 7), -1);
};

export const computePresetDateRange = (
  preset: AnalyticsPreset,
  now = new Date(),
): { startDate: string; endDate: string } | null => {
  const { today, latestCompletedDay } = latestCompletedBusinessDay(now);
  const currentMonth = today.slice(0, 7);
  const lastCompletedMonth = shiftBusinessMonth(currentMonth, -1);

  if (preset === "this_month") {
    return businessMonthDateRange(currentMonth);
  }
  if (preset === "last_month" || preset === "month") {
    return businessMonthDateRange(lastCompletedMonth);
  }
  if (preset === "last_3m" || preset === "3m") {
    const startMonth = shiftBusinessMonth(lastCompletedMonth, -2);
    const endRange = businessMonthDateRange(lastCompletedMonth);
    if (!endRange) return null;
    return { startDate: `${startMonth}-01`, endDate: endRange.endDate };
  }
  if (preset === "last_6m" || preset === "6m") {
    const startMonth = shiftBusinessMonth(lastCompletedMonth, -5);
    const endRange = businessMonthDateRange(lastCompletedMonth);
    if (!endRange) return null;
    return { startDate: `${startMonth}-01`, endDate: endRange.endDate };
  }
  if (preset === "last_12m" || preset === "12m") {
    const startMonth = shiftBusinessMonth(lastCompletedMonth, -11);
    const endRange = businessMonthDateRange(lastCompletedMonth);
    if (!endRange) return null;
    return { startDate: `${startMonth}-01`, endDate: endRange.endDate };
  }
  if (preset === "ytd") {
    const year = today.slice(0, 4);
    const endDate = latestCompletedDay >= `${year}-01-01` ? latestCompletedDay : `${year}-01-01`;
    return { startDate: `${year}-01-01`, endDate };
  }
  return null;
};

const resolveComparisonRange = (
  effectiveStartDate: string,
  effectiveEndDate: string,
  effectiveDays: number,
  compare: AnalyticsCompareMode,
  preset: string,
  isCappedAtCompletedDay: boolean,
): { startDate: string; endDate: string } | null => {
  if (compare === "none") return null;

  if (compare === "yoy") {
    return {
      startDate: shiftBusinessDateYears(effectiveStartDate, -1),
      endDate: shiftBusinessDateYears(effectiveEndDate, -1),
    };
  }

  // Default "previous" comparison rules:
  // 1. YTD -> equivalent elapsed period in previous year
  if (preset === "ytd") {
    return {
      startDate: shiftBusinessDateYears(effectiveStartDate, -1),
      endDate: shiftBusinessDateYears(effectiveEndDate, -1),
    };
  }

  // 2. Completed single or multiple calendar months -> immediately preceding equivalent number of calendar months
  const monthSpan = fullCalendarMonthSpan(effectiveStartDate, effectiveEndDate);
  if (monthSpan !== null) {
    const prevStartMonth = shiftBusinessMonth(effectiveStartDate.slice(0, 7), -monthSpan);
    const prevEndMonth = shiftBusinessMonth(effectiveEndDate.slice(0, 7), -monthSpan);
    const startRange = businessMonthDateRange(prevStartMonth);
    const endRange = businessMonthDateRange(prevEndMonth);
    if (!startRange || !endRange) return null;
    return { startDate: startRange.startDate, endDate: endRange.endDate };
  }

  // 3. Month-to-date (starts on 1st of month, capped mid-month) -> equivalent elapsed days in previous month
  if (
    (preset === "this_month" || isCappedAtCompletedDay) &&
    effectiveStartDate.endsWith("-01") &&
    effectiveStartDate.slice(0, 7) === effectiveEndDate.slice(0, 7)
  ) {
    const prevMonth = shiftBusinessMonth(effectiveStartDate.slice(0, 7), -1);
    const prevMonthRange = businessMonthDateRange(prevMonth);
    if (!prevMonthRange) return null;
    const elapsedDay = Number(effectiveEndDate.slice(8, 10));
    const prevMaxDay = Number(prevMonthRange.endDate.slice(8, 10));
    const clampedDay = Math.min(elapsedDay, prevMaxDay);
    return {
      startDate: `${prevMonth}-01`,
      endDate: `${prevMonth}-${String(clampedDay).padStart(2, "0")}`,
    };
  }

  // 4. Custom or arbitrary range -> immediately preceding interval of equivalent duration
  return {
    startDate: shiftBusinessDateKey(effectiveStartDate, -effectiveDays),
    endDate: shiftBusinessDateKey(effectiveStartDate, -1),
  };
};

export const resolveAnalyticsPeriod = (
  input: AnalyticsPeriodInput,
  now = new Date(),
): ResolvedAnalyticsPeriod => {
  const { today, latestCompletedDay } = latestCompletedBusinessDay(now);
  const compare: AnalyticsCompareMode =
    input.compare === "yoy" || input.compare === "none" ? input.compare : "previous";
  const enforceCutoff = input.enforceHistoricalCutoff ?? true;

  let requestedStartDate: string;
  let requestedEndDate: string;
  let preset = input.preset ?? "custom";

  if (input.startDate && input.endDate) {
    if (!isValidBusinessDateKey(input.startDate) || !isValidBusinessDateKey(input.endDate)) {
      throw new Error("Invalid analytics date range");
    }
    requestedStartDate = input.startDate;
    requestedEndDate = input.endDate;
    if (!input.preset) {
      preset =
        fullCalendarMonthSpan(requestedStartDate, requestedEndDate) === 1 ? "month" : "custom";
    }
  } else if (input.month) {
    const monthRange = businessMonthDateRange(input.month);
    if (!monthRange) throw new Error("Invalid analytics month");
    requestedStartDate = monthRange.startDate;
    requestedEndDate = monthRange.endDate;
    preset = input.preset ?? "month";
  } else {
    const defaultPreset: AnalyticsPreset = input.preset ?? "last_month";
    const computed = computePresetDateRange(defaultPreset, now);
    if (!computed) throw new Error("Invalid analytics preset");
    requestedStartDate = computed.startDate;
    requestedEndDate = computed.endDate;
    preset = defaultPreset;
  }

  if (requestedStartDate < "1901-01-01" || requestedEndDate > "9997-12-31") {
    throw new Error("Analytics date out of supported bounds");
  }

  const requestedBounds = businessDateRangeBounds(requestedStartDate, requestedEndDate);
  if (!requestedBounds || requestedBounds.days < 1 || requestedBounds.days > MAX_ANALYTICS_RANGE_DAYS) {
    throw new Error("Invalid analytics date range");
  }

  // Live Forward Outlook is ALWAYS anchored to today in Asia/Bangkok (3 calendar months: current, +1, +2)
  const liveCurrentMonth = today.slice(0, 7);
  const isCurrentMonth =
    enforceCutoff &&
    requestedEndDate > latestCompletedDay &&
    requestedStartDate.slice(0, 7) === liveCurrentMonth &&
    fullCalendarMonthSpan(requestedStartDate, requestedEndDate) === 1;

  // Determine historical effective range vs future/in-progress portion.
  // For the active calendar month (Option B), all metrics and breakdowns use the full calendar month
  // (actuals so far + existing on-the-books reservations) so every card reconciles to 0.00 THB,
  // while still tracking futureStartDate/futureEndDate for the "today" chart boundary.
  let hasCompletedDays = true;
  let isCappedAtCompletedDay = false;
  let effectiveStartDate = requestedStartDate;
  let effectiveEndDate = requestedEndDate;
  let hasFuturePortion = false;
  let futureStartDate: string | null = null;
  let futureEndDate: string | null = null;

  if (isCurrentMonth) {
    hasFuturePortion = true;
    futureStartDate =
      requestedStartDate > latestCompletedDay
        ? requestedStartDate
        : shiftBusinessDateKey(latestCompletedDay, 1);
    futureEndDate = requestedEndDate;
  } else if (enforceCutoff && requestedEndDate > latestCompletedDay) {
    isCappedAtCompletedDay = true;
    hasFuturePortion = true;
    futureEndDate = requestedEndDate;

    if (requestedStartDate > latestCompletedDay) {
      // Entire requested range is today or in the future
      hasCompletedDays = false;
      futureStartDate = requestedStartDate;
      effectiveStartDate = requestedStartDate;
      effectiveEndDate = requestedStartDate;
    } else {
      effectiveEndDate = latestCompletedDay;
      futureStartDate = shiftBusinessDateKey(latestCompletedDay, 1);
    }
  }

  const effectiveBounds = hasCompletedDays
    ? businessDateRangeBounds(effectiveStartDate, effectiveEndDate)!
    : {
        start: requestedBounds.start,
        end: requestedBounds.start, // empty 0-day interval
        days: 0,
      };

  const futureBounds =
    hasFuturePortion && futureStartDate && futureEndDate
      ? businessDateRangeBounds(futureStartDate, futureEndDate)
      : null;

  const comparisonRange = hasCompletedDays
    ? resolveComparisonRange(
        effectiveStartDate,
        effectiveEndDate,
        effectiveBounds.days,
        compare,
        preset,
        isCappedAtCompletedDay,
      )
    : null;

  const prevBounds = comparisonRange
    ? businessDateRangeBounds(comparisonRange.startDate, comparisonRange.endDate)
    : null;

  const month = requestedStartDate.slice(0, 7);
  const previousMonth = comparisonRange
    ? comparisonRange.startDate.slice(0, 7)
    : shiftBusinessMonth(month, -1);
  const nextMonth = shiftBusinessMonth(requestedEndDate.slice(0, 7), 1);
  const nextMonthBounds = businessMonthBounds(nextMonth)!;

  const liveMonthPlus2 = shiftBusinessMonth(liveCurrentMonth, 2);
  const liveOutlookEnd = businessMonthBounds(liveMonthPlus2)!.end;
  const legacyOutlookEnd = new Date(
    Math.max(requestedBounds.end.getTime() + 90 * BUSINESS_DAY_MS, nextMonthBounds.end.getTime()),
  );

  return {
    preset,
    today,
    latestCompletedDay,
    requestedStartDate,
    requestedEndDate,
    requestedStart: requestedBounds.start,
    requestedEnd: requestedBounds.end,
    requestedDays: requestedBounds.days,
    hasCompletedDays,
    isCappedAtCompletedDay,
    startDate: effectiveStartDate,
    endDate: effectiveEndDate,
    start: effectiveBounds.start,
    end: effectiveBounds.end,
    days: effectiveBounds.days,
    hasFuturePortion,
    futureStartDate,
    futureEndDate,
    futureStart: futureBounds?.start ?? null,
    futureEnd: futureBounds?.end ?? null,
    futureDays: futureBounds?.days ?? 0,
    compare,
    previousStartDate: comparisonRange?.startDate ?? null,
    previousEndDate: comparisonRange?.endDate ?? null,
    previousStart: prevBounds?.start ?? null,
    previousEnd: prevBounds?.end ?? null,
    previousDays: prevBounds?.days ?? 0,
    isCurrentMonth,
    month,
    previousMonth,
    nextMonth,
    nextMonthBounds,
    liveCurrentMonth,
    liveOutlookEnd,
    legacyOutlookEnd,
  };
};
