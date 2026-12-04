"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fullCalendarMonthSpan = exports.shiftBusinessDateYears = exports.shiftBusinessDateKey = exports.shiftBusinessMonth = exports.businessMonthDateRange = exports.businessMonthBounds = exports.businessDateRangeBounds = exports.isValidBusinessDateKey = exports.businessDateStart = exports.businessDateKey = exports.BUSINESS_DAY_MS = void 0;
/** Business dates always use Asia/Bangkok, independently of the server timezone. */
exports.BUSINESS_DAY_MS = 86400000;
const BANGKOK_OFFSET_MS = 7 * 3600000;
const businessDateKey = (date) => new Date(date.getTime() + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
exports.businessDateKey = businessDateKey;
const businessDateStart = (date) => new Date(`${(0, exports.businessDateKey)(date)}T00:00:00+07:00`);
exports.businessDateStart = businessDateStart;
const isValidBusinessDateKey = (value) => {
    if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value))
        return false;
    const [year, month, day] = value.split("-").map(Number);
    if (year < 1900 || year > 9998)
        return false;
    const check = new Date(Date.UTC(year, month - 1, day));
    return (check.getUTCFullYear() === year &&
        check.getUTCMonth() === month - 1 &&
        check.getUTCDate() === day);
};
exports.isValidBusinessDateKey = isValidBusinessDateKey;
const businessDateRangeBounds = (startDate, endDate) => {
    if (!(0, exports.isValidBusinessDateKey)(startDate) || !(0, exports.isValidBusinessDateKey)(endDate))
        return null;
    if (startDate > endDate)
        return null;
    const start = new Date(`${startDate}T00:00:00+07:00`);
    const end = new Date(new Date(`${endDate}T00:00:00+07:00`).getTime() + exports.BUSINESS_DAY_MS);
    const days = Math.round((end.getTime() - start.getTime()) / exports.BUSINESS_DAY_MS);
    return { start, end, days };
};
exports.businessDateRangeBounds = businessDateRangeBounds;
const businessMonthBounds = (month) => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
        return null;
    const [year, number] = month.split("-").map(Number);
    if (year < 1900 || year > 9998)
        return null;
    return {
        start: new Date(Date.UTC(year, number - 1, 1) - BANGKOK_OFFSET_MS),
        end: new Date(Date.UTC(year, number, 1) - BANGKOK_OFFSET_MS),
    };
};
exports.businessMonthBounds = businessMonthBounds;
const businessMonthDateRange = (month) => {
    const bounds = (0, exports.businessMonthBounds)(month);
    if (!bounds)
        return null;
    return {
        startDate: `${month}-01`,
        endDate: (0, exports.businessDateKey)(new Date(bounds.end.getTime() - exports.BUSINESS_DAY_MS)),
    };
};
exports.businessMonthDateRange = businessMonthDateRange;
const shiftBusinessMonth = (month, offset) => {
    const [year, number] = month.split("-").map(Number);
    return new Date(Date.UTC(year, number - 1 + offset, 1)).toISOString().slice(0, 7);
};
exports.shiftBusinessMonth = shiftBusinessMonth;
const shiftBusinessDateKey = (dateKey, days) => {
    const [year, month, day] = dateKey.split("-").map(Number);
    return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
};
exports.shiftBusinessDateKey = shiftBusinessDateKey;
const shiftBusinessDateYears = (dateKey, years) => {
    const [year, month, day] = dateKey.split("-").map(Number);
    const targetYear = year + years;
    const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, month, 0)).getUTCDate();
    const clampedDay = Math.min(day, lastDayOfTargetMonth);
    return new Date(Date.UTC(targetYear, month - 1, clampedDay)).toISOString().slice(0, 10);
};
exports.shiftBusinessDateYears = shiftBusinessDateYears;
/** Returns number of full calendar months if startDate is the 1st and endDate is the last day of its month; otherwise null. */
const fullCalendarMonthSpan = (startDate, endDate) => {
    if (!startDate.endsWith("-01"))
        return null;
    const endMonthRange = (0, exports.businessMonthDateRange)(endDate.slice(0, 7));
    if (!endMonthRange || endMonthRange.endDate !== endDate)
        return null;
    const [sy, sm] = startDate.slice(0, 7).split("-").map(Number);
    const [ey, em] = endDate.slice(0, 7).split("-").map(Number);
    const span = (ey - sy) * 12 + (em - sm) + 1;
    return span >= 1 ? span : null;
};
exports.fullCalendarMonthSpan = fullCalendarMonthSpan;
//# sourceMappingURL=businessDateHelpers.js.map