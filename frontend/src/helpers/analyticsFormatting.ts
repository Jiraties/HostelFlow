import type { AnalyticsGranularity, AnalyticsPreset, AnalyticsResponse } from "../types/analytics";

export const analyticsMoney = (amount: number) =>
  `${amount < 0 ? "−" : ""}฿${Math.abs(amount).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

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

export const analyticsShortMonthLabel = (month: string) =>
  new Date(`${month}-01T00:00:00+07:00`).toLocaleDateString("en-US", {
    month: "short",
    year: "2-digit",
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
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Bangkok",
  });

export const currentAnalyticsMonth = () => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")!.value}-${parts.find((part) => part.type === "month")!.value}`;
};

export const currentAnalyticsDate = () => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")!.value}-${parts.find((part) => part.type === "month")!.value}-${parts.find((part) => part.type === "day")!.value}`;
};

const monthLastDay = (month: string) => {
  const [year, num] = month.split("-").map(Number);
  const last = new Date(Date.UTC(year, num, 0)).getUTCDate();
  return `${month}-${String(last).padStart(2, "0")}`;
};

const shiftMonth = (month: string, offset: number) => {
  const [year, num] = month.split("-").map(Number);
  return new Date(Date.UTC(year, num - 1 + offset, 1)).toISOString().slice(0, 7);
};

export const computeAnalyticsPresetRange = (
  preset: Exclude<AnalyticsPreset, "custom">,
  anchorMonth: string,
): { startDate: string; endDate: string } => {
  const endMonth = anchorMonth;
  if (preset === "month") {
    return { startDate: `${endMonth}-01`, endDate: monthLastDay(endMonth) };
  }
  if (preset === "3m") {
    const startMonth = shiftMonth(endMonth, -2);
    return { startDate: `${startMonth}-01`, endDate: monthLastDay(endMonth) };
  }
  if (preset === "6m") {
    const startMonth = shiftMonth(endMonth, -5);
    return { startDate: `${startMonth}-01`, endDate: monthLastDay(endMonth) };
  }
  if (preset === "12m") {
    const startMonth = shiftMonth(endMonth, -11);
    return { startDate: `${startMonth}-01`, endDate: monthLastDay(endMonth) };
  }
  // ytd
  const today = currentAnalyticsDate();
  const year = today.slice(0, 4);
  return { startDate: `${year}-01-01`, endDate: today };
};

export const analyticsPeriodLabel = (
  startDate: string,
  endDate: string,
  preset?: string,
) => {
  if (preset === "month" || (startDate.endsWith("-01") && startDate.slice(0, 7) === endDate.slice(0, 7) && endDate === monthLastDay(startDate.slice(0, 7)))) {
    return analyticsMonthLabel(startDate.slice(0, 7));
  }
  if (startDate.endsWith("-01") && endDate === monthLastDay(endDate.slice(0, 7))) {
    return `${analyticsShortMonthLabel(startDate.slice(0, 7))} – ${analyticsShortMonthLabel(endDate.slice(0, 7))}`;
  }
  return `${analyticsFullDateLabel(startDate)} – ${analyticsFullDateLabel(endDate)}`;
};

export const analyticsComparisonLabel = (period: AnalyticsResponse["period"]) => {
  const range = analyticsPeriodLabel(
    period.previousStartDate,
    period.previousEndDate,
    period.preset === "month" ? "month" : undefined,
  );
  return period.compare === "yoy" ? `vs ${range} (YoY)` : `vs ${range}`;
};

export const analyticsTrendAxisLabel = (key: string, granularity: AnalyticsGranularity) => {
  if (granularity === "month") return analyticsShortMonthLabel(key);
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
