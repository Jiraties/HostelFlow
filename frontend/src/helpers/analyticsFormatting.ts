import type { AnalyticsGranularity, AnalyticsPreset } from "../types/analytics";

/** Full-precision baht formatting for tables, tooltips, and detailed breakdowns. */
export const analyticsMoney = (amount: number) =>
  `${amount < 0 ? "−" : ""}฿${Math.abs(amount).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

/** Whole-baht formatting for headline KPI cards. */
export const analyticsWholeMoney = (amount: number) =>
  `${amount < 0 ? "−" : ""}฿${Math.round(Math.abs(amount)).toLocaleString("en-US")}`;

export const analyticsCompactMoney = (amount: number) => {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "−" : "";
  if (abs >= 1_000_000) return `${sign}฿${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}฿${(abs / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
  return `${sign}฿${abs.toFixed(0)}`;
};

export const analyticsMonthLabel = (month: string) =>
  new Date(`${month}-01T00:00:00+07:00`).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "Asia/Bangkok",
  });

export const analyticsShortMonthName = (month: string) =>
  new Date(`${month}-01T00:00:00+07:00`).toLocaleDateString("en-US", {
    month: "short",
    timeZone: "Asia/Bangkok",
  });

export const analyticsShortMonthYear = (month: string) =>
  new Date(`${month}-01T00:00:00+07:00`).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "Asia/Bangkok",
  });

export const analyticsDateLabel = (date: string) =>
  new Date(`${date}T00:00:00+07:00`).toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Bangkok",
  });

export const analyticsFullDateLabel = (date: string) =>
  new Date(`${date}T00:00:00+07:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "Asia/Bangkok",
  });

export const currentAnalyticsDate = () => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")!.value}-${parts.find((part) => part.type === "month")!.value}-${parts.find((part) => part.type === "day")!.value}`;
};

export const currentAnalyticsMonth = () => currentAnalyticsDate().slice(0, 7);

export const shiftAnalyticsDate = (dateKey: string, days: number) => {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

export const shiftAnalyticsMonth = (month: string, offset: number) => {
  const [year, num] = month.split("-").map(Number);
  return new Date(Date.UTC(year, num - 1 + offset, 1)).toISOString().slice(0, 7);
};

export const monthLastDayKey = (month: string) => {
  const [year, num] = month.split("-").map(Number);
  const last = new Date(Date.UTC(year, num, 0)).getUTCDate();
  return `${month}-${String(last).padStart(2, "0")}`;
};

export const fullMonthSpan = (startDate: string, endDate: string): number | null => {
  if (!startDate.endsWith("-01")) return null;
  const endMonth = endDate.slice(0, 7);
  if (endDate !== monthLastDayKey(endMonth)) return null;
  const [sy, sm] = startDate.slice(0, 7).split("-").map(Number);
  const [ey, em] = endMonth.split("-").map(Number);
  const span = (ey - sy) * 12 + (em - sm) + 1;
  return span >= 1 ? span : null;
};

export const computePresetRange = (
  preset: Exclude<AnalyticsPreset, "custom">,
): { startDate: string; endDate: string } => {
  const today = currentAnalyticsDate();
  const latestCompletedDay = shiftAnalyticsDate(today, -1);
  const currentMonth = today.slice(0, 7);
  const lastCompletedMonth = shiftAnalyticsMonth(currentMonth, -1);

  if (preset === "this_month") {
    return { startDate: `${currentMonth}-01`, endDate: monthLastDayKey(currentMonth) };
  }
  if (preset === "last_month" || preset === "month") {
    return { startDate: `${lastCompletedMonth}-01`, endDate: monthLastDayKey(lastCompletedMonth) };
  }
  if (preset === "last_3m") {
    return {
      startDate: `${shiftAnalyticsMonth(lastCompletedMonth, -2)}-01`,
      endDate: monthLastDayKey(lastCompletedMonth),
    };
  }
  if (preset === "last_6m") {
    return {
      startDate: `${shiftAnalyticsMonth(lastCompletedMonth, -5)}-01`,
      endDate: monthLastDayKey(lastCompletedMonth),
    };
  }
  if (preset === "last_12m") {
    return {
      startDate: `${shiftAnalyticsMonth(lastCompletedMonth, -11)}-01`,
      endDate: monthLastDayKey(lastCompletedMonth),
    };
  }
  // ytd
  const year = today.slice(0, 4);
  const endDate = latestCompletedDay >= `${year}-01-01` ? latestCompletedDay : `${year}-01-01`;
  return { startDate: `${year}-01-01`, endDate };
};

export const shiftAnalyticsPeriod = (
  startDate: string,
  endDate: string,
  preset: AnalyticsPreset,
  direction: -1 | 1,
): { startDate: string; endDate: string; preset: AnalyticsPreset } => {
  const today = currentAnalyticsDate();
  const currentMonth = today.slice(0, 7);
  const lastCompletedMonth = shiftAnalyticsMonth(currentMonth, -1);

  if (preset === "ytd") {
    const targetYear = Number(startDate.slice(0, 4)) + direction;
    const currentYear = Number(today.slice(0, 4));
    if (targetYear >= currentYear) {
      const ytd = computePresetRange("ytd");
      return { ...ytd, preset: "ytd" };
    }
    return {
      startDate: `${targetYear}-01-01`,
      endDate: `${targetYear}-12-31`,
      preset: "custom",
    };
  }

  const span = fullMonthSpan(startDate, endDate);
  if (span !== null) {
    const nextStartMonth = shiftAnalyticsMonth(startDate.slice(0, 7), direction * span);
    const nextEndMonth = shiftAnalyticsMonth(endDate.slice(0, 7), direction * span);
    const nextStart = `${nextStartMonth}-01`;
    const nextEnd = monthLastDayKey(nextEndMonth);
    let nextPreset: AnalyticsPreset = preset;
    if (span === 1) {
      if (nextStartMonth === currentMonth) nextPreset = "this_month";
      else if (nextStartMonth === lastCompletedMonth) nextPreset = "last_month";
      else if (preset !== "custom") nextPreset = "month";
    }
    return { startDate: nextStart, endDate: nextEnd, preset: nextPreset };
  }

  const days =
    Math.round(
      (Date.parse(`${endDate}T00:00:00+07:00`) - Date.parse(`${startDate}T00:00:00+07:00`)) /
        86400000,
    ) + 1;
  return {
    startDate: shiftAnalyticsDate(startDate, direction * days),
    endDate: shiftAnalyticsDate(endDate, direction * days),
    preset: "custom",
  };
};

export const canShiftAnalyticsForward = (endDate: string) => {
  const currentMonthEnd = monthLastDayKey(currentAnalyticsMonth());
  return endDate < currentMonthEnd;
};

/**
 * Unambiguous date range formatting:
 * - Single full month: "November 2026"
 * - Multiple full months same year: "Sep–Nov 2026"
 * - Multiple full months cross-year: "Dec 2025 – Nov 2026"
 * - Partial range same month: "Dec 1–14, 2026"
 * - Partial range same year: "Nov 15 – Dec 14, 2026"
 * - Partial range cross-year: "Dec 15, 2025 – Jan 14, 2026"
 */
export const analyticsUnambiguousRangeLabel = (startDate: string, endDate: string) => {
  const span = fullMonthSpan(startDate, endDate);
  const startMonth = startDate.slice(0, 7);
  const endMonth = endDate.slice(0, 7);
  const startYear = startDate.slice(0, 4);
  const endYear = endDate.slice(0, 4);

  if (span === 1) return analyticsMonthLabel(startMonth);
  if (span !== null) {
    if (startYear === endYear) {
      return `${analyticsShortMonthName(startMonth)}–${analyticsShortMonthName(endMonth)} ${endYear}`;
    }
    return `${analyticsShortMonthYear(startMonth)} – ${analyticsShortMonthYear(endMonth)}`;
  }

  if (startDate === endDate) return analyticsFullDateLabel(startDate);

  if (startMonth === endMonth) {
    const startDay = Number(startDate.slice(8, 10));
    const endDay = Number(endDate.slice(8, 10));
    return `${analyticsShortMonthName(startMonth)} ${startDay}–${endDay}, ${endYear}`;
  }
  if (startYear === endYear) {
    return `${analyticsDateLabel(startDate)} – ${analyticsDateLabel(endDate)}, ${endYear}`;
  }
  return `${analyticsFullDateLabel(startDate)} – ${analyticsFullDateLabel(endDate)}`;
};

export const analyticsTrendAxisLabel = (key: string, granularity: AnalyticsGranularity) => {
  if (granularity === "month") return analyticsShortMonthYear(key);
  return analyticsDateLabel(key);
};

let regionDisplayNames: Intl.DisplayNames | null = null;
try {
  regionDisplayNames = new Intl.DisplayNames(["en"], { type: "region" });
} catch {
  regionDisplayNames = null;
}

export const analyticsCountryLabel = (code: string) => {
  if (code === "OTHER") return "Other";
  if (/^[A-Z]{2}$/.test(code) && regionDisplayNames) {
    return regionDisplayNames.of(code) || code;
  }
  return code;
};
