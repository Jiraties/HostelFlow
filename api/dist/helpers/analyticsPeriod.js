"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveAnalyticsPeriod = exports.computePresetDateRange = exports.latestCompletedBusinessMonth = exports.latestCompletedBusinessDay = exports.ALLOWED_ANALYTICS_PRESETS = exports.MAX_ANALYTICS_RANGE_DAYS = void 0;
const businessDateHelpers_1 = require("./businessDateHelpers");
exports.MAX_ANALYTICS_RANGE_DAYS = 366;
exports.ALLOWED_ANALYTICS_PRESETS = new Set([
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
const latestCompletedBusinessDay = (now = new Date()) => {
    const today = (0, businessDateHelpers_1.businessDateKey)(now);
    return {
        today,
        latestCompletedDay: (0, businessDateHelpers_1.shiftBusinessDateKey)(today, -1),
    };
};
exports.latestCompletedBusinessDay = latestCompletedBusinessDay;
const latestCompletedBusinessMonth = (now = new Date()) => {
    const today = (0, businessDateHelpers_1.businessDateKey)(now);
    return (0, businessDateHelpers_1.shiftBusinessMonth)(today.slice(0, 7), -1);
};
exports.latestCompletedBusinessMonth = latestCompletedBusinessMonth;
const computePresetDateRange = (preset, now = new Date()) => {
    const { today, latestCompletedDay } = (0, exports.latestCompletedBusinessDay)(now);
    const currentMonth = today.slice(0, 7);
    const lastCompletedMonth = (0, businessDateHelpers_1.shiftBusinessMonth)(currentMonth, -1);
    if (preset === "this_month") {
        return (0, businessDateHelpers_1.businessMonthDateRange)(currentMonth);
    }
    if (preset === "last_month" || preset === "month") {
        return (0, businessDateHelpers_1.businessMonthDateRange)(lastCompletedMonth);
    }
    if (preset === "last_3m" || preset === "3m") {
        const startMonth = (0, businessDateHelpers_1.shiftBusinessMonth)(lastCompletedMonth, -2);
        const endRange = (0, businessDateHelpers_1.businessMonthDateRange)(lastCompletedMonth);
        if (!endRange)
            return null;
        return { startDate: `${startMonth}-01`, endDate: endRange.endDate };
    }
    if (preset === "last_6m" || preset === "6m") {
        const startMonth = (0, businessDateHelpers_1.shiftBusinessMonth)(lastCompletedMonth, -5);
        const endRange = (0, businessDateHelpers_1.businessMonthDateRange)(lastCompletedMonth);
        if (!endRange)
            return null;
        return { startDate: `${startMonth}-01`, endDate: endRange.endDate };
    }
    if (preset === "last_12m" || preset === "12m") {
        const startMonth = (0, businessDateHelpers_1.shiftBusinessMonth)(lastCompletedMonth, -11);
        const endRange = (0, businessDateHelpers_1.businessMonthDateRange)(lastCompletedMonth);
        if (!endRange)
            return null;
        return { startDate: `${startMonth}-01`, endDate: endRange.endDate };
    }
    if (preset === "ytd") {
        const year = today.slice(0, 4);
        const endDate = latestCompletedDay >= `${year}-01-01` ? latestCompletedDay : `${year}-01-01`;
        return { startDate: `${year}-01-01`, endDate };
    }
    return null;
};
exports.computePresetDateRange = computePresetDateRange;
const resolveComparisonRange = (effectiveStartDate, effectiveEndDate, effectiveDays, compare, preset, isCappedAtCompletedDay) => {
    if (compare === "none")
        return null;
    if (compare === "yoy") {
        return {
            startDate: (0, businessDateHelpers_1.shiftBusinessDateYears)(effectiveStartDate, -1),
            endDate: (0, businessDateHelpers_1.shiftBusinessDateYears)(effectiveEndDate, -1),
        };
    }
    // Default "previous" comparison rules:
    // 1. YTD -> equivalent elapsed period in previous year
    if (preset === "ytd") {
        return {
            startDate: (0, businessDateHelpers_1.shiftBusinessDateYears)(effectiveStartDate, -1),
            endDate: (0, businessDateHelpers_1.shiftBusinessDateYears)(effectiveEndDate, -1),
        };
    }
    // 2. Completed single or multiple calendar months -> immediately preceding equivalent number of calendar months
    const monthSpan = (0, businessDateHelpers_1.fullCalendarMonthSpan)(effectiveStartDate, effectiveEndDate);
    if (monthSpan !== null) {
        const prevStartMonth = (0, businessDateHelpers_1.shiftBusinessMonth)(effectiveStartDate.slice(0, 7), -monthSpan);
        const prevEndMonth = (0, businessDateHelpers_1.shiftBusinessMonth)(effectiveEndDate.slice(0, 7), -monthSpan);
        const startRange = (0, businessDateHelpers_1.businessMonthDateRange)(prevStartMonth);
        const endRange = (0, businessDateHelpers_1.businessMonthDateRange)(prevEndMonth);
        if (!startRange || !endRange)
            return null;
        return { startDate: startRange.startDate, endDate: endRange.endDate };
    }
    // 3. Month-to-date (starts on 1st of month, capped mid-month) -> equivalent elapsed days in previous month
    if ((preset === "this_month" || isCappedAtCompletedDay) &&
        effectiveStartDate.endsWith("-01") &&
        effectiveStartDate.slice(0, 7) === effectiveEndDate.slice(0, 7)) {
        const prevMonth = (0, businessDateHelpers_1.shiftBusinessMonth)(effectiveStartDate.slice(0, 7), -1);
        const prevMonthRange = (0, businessDateHelpers_1.businessMonthDateRange)(prevMonth);
        if (!prevMonthRange)
            return null;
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
        startDate: (0, businessDateHelpers_1.shiftBusinessDateKey)(effectiveStartDate, -effectiveDays),
        endDate: (0, businessDateHelpers_1.shiftBusinessDateKey)(effectiveStartDate, -1),
    };
};
const resolveAnalyticsPeriod = (input, now = new Date()) => {
    const { today, latestCompletedDay } = (0, exports.latestCompletedBusinessDay)(now);
    const compare = input.compare === "yoy" || input.compare === "none" ? input.compare : "previous";
    const enforceCutoff = input.enforceHistoricalCutoff ?? true;
    let requestedStartDate;
    let requestedEndDate;
    let preset = input.preset ?? "custom";
    if (input.startDate && input.endDate) {
        if (!(0, businessDateHelpers_1.isValidBusinessDateKey)(input.startDate) || !(0, businessDateHelpers_1.isValidBusinessDateKey)(input.endDate)) {
            throw new Error("Invalid analytics date range");
        }
        requestedStartDate = input.startDate;
        requestedEndDate = input.endDate;
        if (!input.preset) {
            preset =
                (0, businessDateHelpers_1.fullCalendarMonthSpan)(requestedStartDate, requestedEndDate) === 1 ? "month" : "custom";
        }
    }
    else if (input.month) {
        const monthRange = (0, businessDateHelpers_1.businessMonthDateRange)(input.month);
        if (!monthRange)
            throw new Error("Invalid analytics month");
        requestedStartDate = monthRange.startDate;
        requestedEndDate = monthRange.endDate;
        preset = input.preset ?? "month";
    }
    else {
        const defaultPreset = input.preset ?? "last_month";
        const computed = (0, exports.computePresetDateRange)(defaultPreset, now);
        if (!computed)
            throw new Error("Invalid analytics preset");
        requestedStartDate = computed.startDate;
        requestedEndDate = computed.endDate;
        preset = defaultPreset;
    }
    if (requestedStartDate < "1901-01-01" || requestedEndDate > "9997-12-31") {
        throw new Error("Analytics date out of supported bounds");
    }
    const requestedBounds = (0, businessDateHelpers_1.businessDateRangeBounds)(requestedStartDate, requestedEndDate);
    if (!requestedBounds || requestedBounds.days < 1 || requestedBounds.days > exports.MAX_ANALYTICS_RANGE_DAYS) {
        throw new Error("Invalid analytics date range");
    }
    // Live Forward Outlook is ALWAYS anchored to today in Asia/Bangkok (3 calendar months: current, +1, +2)
    const liveCurrentMonth = today.slice(0, 7);
    const isCurrentMonth = enforceCutoff &&
        requestedEndDate > latestCompletedDay &&
        requestedStartDate.slice(0, 7) === liveCurrentMonth &&
        (0, businessDateHelpers_1.fullCalendarMonthSpan)(requestedStartDate, requestedEndDate) === 1;
    // Determine historical effective range vs future/in-progress portion.
    // For the active calendar month (Option B), all metrics and breakdowns use the full calendar month
    // (actuals so far + existing on-the-books reservations) so every card reconciles to 0.00 THB,
    // while still tracking futureStartDate/futureEndDate for the "today" chart boundary.
    let hasCompletedDays = true;
    let isCappedAtCompletedDay = false;
    let effectiveStartDate = requestedStartDate;
    let effectiveEndDate = requestedEndDate;
    let hasFuturePortion = false;
    let futureStartDate = null;
    let futureEndDate = null;
    if (isCurrentMonth) {
        hasFuturePortion = true;
        futureStartDate =
            requestedStartDate > latestCompletedDay
                ? requestedStartDate
                : (0, businessDateHelpers_1.shiftBusinessDateKey)(latestCompletedDay, 1);
        futureEndDate = requestedEndDate;
    }
    else if (enforceCutoff && requestedEndDate > latestCompletedDay) {
        isCappedAtCompletedDay = true;
        hasFuturePortion = true;
        futureEndDate = requestedEndDate;
        if (requestedStartDate > latestCompletedDay) {
            // Entire requested range is today or in the future
            hasCompletedDays = false;
            futureStartDate = requestedStartDate;
            effectiveStartDate = requestedStartDate;
            effectiveEndDate = requestedStartDate;
        }
        else {
            effectiveEndDate = latestCompletedDay;
            futureStartDate = (0, businessDateHelpers_1.shiftBusinessDateKey)(latestCompletedDay, 1);
        }
    }
    const effectiveBounds = hasCompletedDays
        ? (0, businessDateHelpers_1.businessDateRangeBounds)(effectiveStartDate, effectiveEndDate)
        : {
            start: requestedBounds.start,
            end: requestedBounds.start, // empty 0-day interval
            days: 0,
        };
    const futureBounds = hasFuturePortion && futureStartDate && futureEndDate
        ? (0, businessDateHelpers_1.businessDateRangeBounds)(futureStartDate, futureEndDate)
        : null;
    const comparisonRange = hasCompletedDays
        ? resolveComparisonRange(effectiveStartDate, effectiveEndDate, effectiveBounds.days, compare, preset, isCappedAtCompletedDay)
        : null;
    const prevBounds = comparisonRange
        ? (0, businessDateHelpers_1.businessDateRangeBounds)(comparisonRange.startDate, comparisonRange.endDate)
        : null;
    const month = requestedStartDate.slice(0, 7);
    const previousMonth = comparisonRange
        ? comparisonRange.startDate.slice(0, 7)
        : (0, businessDateHelpers_1.shiftBusinessMonth)(month, -1);
    const nextMonth = (0, businessDateHelpers_1.shiftBusinessMonth)(requestedEndDate.slice(0, 7), 1);
    const nextMonthBounds = (0, businessDateHelpers_1.businessMonthBounds)(nextMonth);
    const liveMonthPlus2 = (0, businessDateHelpers_1.shiftBusinessMonth)(liveCurrentMonth, 2);
    const liveOutlookEnd = (0, businessDateHelpers_1.businessMonthBounds)(liveMonthPlus2).end;
    const legacyOutlookEnd = new Date(Math.max(requestedBounds.end.getTime() + 90 * businessDateHelpers_1.BUSINESS_DAY_MS, nextMonthBounds.end.getTime()));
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
exports.resolveAnalyticsPeriod = resolveAnalyticsPeriod;
//# sourceMappingURL=analyticsPeriod.js.map