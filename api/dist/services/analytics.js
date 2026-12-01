"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildAnalytics = exports.buildRangeAnalytics = exports.resolveAnalyticsPeriod = exports.percentageChange = exports.MAX_ANALYTICS_RANGE_DAYS = void 0;
const roomInventory_1 = require("../config/roomInventory");
const roomStayHelpers_1 = require("../helpers/roomStayHelpers");
const expectedStayRevenueHelpers_1 = require("../helpers/expectedStayRevenueHelpers");
const occupancyHelpers_1 = require("../helpers/occupancyHelpers");
const businessDateHelpers_1 = require("../helpers/businessDateHelpers");
exports.MAX_ANALYTICS_RANGE_DAYS = 366;
const money = (value) => Number(value.toFixed(2));
const percent = (value) => Number((value * 100).toFixed(2));
const percentageChange = (value, previous) => previous === 0 ? (value === 0 ? 0 : null) : Number((((value - previous) / Math.abs(previous)) * 100).toFixed(1));
exports.percentageChange = percentageChange;
const channelNames = {
    BOOK: "Booking.com",
    HOST: "Hostelworld",
    WALK: "Walk-In",
    TRAV: "Traveloka",
    AGOD: "Agoda",
};
const PAID_METHODS = ["OTA", "Cash", "Card", "Transfer", "Unpaid"];
const SERVICE_META = {
    slowBoat: { label: "Slow Boat", category: "tours" },
    joinTour: { label: "Join Tour", category: "tours" },
    trek2D: { label: "2-Day Trek", category: "tours" },
    onlyWalk: { label: "Only Walk", category: "tours" },
    sleeperBus: { label: "Sleeper Bus", category: "tours" },
    motorbike: { label: "Motorbike", category: "rentals" },
    bicycle: { label: "Bicycle", category: "rentals" },
    car: { label: "Car", category: "rentals" },
    towel: { label: "Towel", category: "extras" },
    laundry: { label: "Laundry", category: "extras" },
    extraBed: { label: "Extra Bed", category: "extras" },
    pickACraft: { label: "Pick a Craft", category: "extras" },
    setMenu: { label: "Set Menu", category: "extras" },
    rainCoat: { label: "Rain Coat", category: "extras" },
    passwordLock: { label: "Password Lock", category: "extras" },
    cooking: { label: "Cooking Class", category: "extras" },
    misc: { label: "Misc", category: "extras" },
};
const TOUR_SERVICE_TYPES = new Set(["slowBoat", "joinTour", "trek2D", "onlyWalk"]);
const ROOM_BLOCK_LABELS = {
    maintenance: "ซ่อมบำรุง",
    house_use: "ใช้ภายใน / เจ้าของเข้าพัก",
    cleaning: "ทำความสะอาด",
    temporary_hold: "กั๊กห้องชั่วคราว",
    other: "อื่นๆ",
};
const DAY_OF_WEEK_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const inventory = (0, roomInventory_1.activeRoomInventory)();
const inventoryById = new Map(inventory.map((room) => [room.id, room]));
const capacity = inventory.reduce((sum, room) => sum + room.capacity, 0);
const privateIds = new Set(inventory.filter((room) => room.category === "private").map((room) => room.id));
const roomGroupForId = (roomId) => {
    const room = inventoryById.get(roomId);
    if (!room)
        return null;
    if (room.category === "private")
        return room.id;
    return room.id.replace(/\s+\d+$/, "");
};
const ROOM_GROUPS = (() => {
    const map = new Map();
    for (const room of inventory) {
        const groupId = roomGroupForId(room.id);
        const list = map.get(groupId) ?? [];
        list.push(room);
        map.set(groupId, list);
    }
    return Array.from(map.entries()).map(([id, rooms]) => ({
        id,
        name: id,
        category: rooms[0].category,
        rooms,
        roomIds: new Set(rooms.map((room) => room.id)),
        capacity: rooms.reduce((sum, room) => sum + room.capacity, 0),
    }));
})();
const resolveAnalyticsPeriod = (options) => {
    const compare = options.compare === "yoy" ? "yoy" : "previous";
    const range = (0, businessDateHelpers_1.businessDateRangeBounds)(options.startDate, options.endDate);
    if (!range || range.days < 1 || range.days > exports.MAX_ANALYTICS_RANGE_DAYS) {
        throw new Error("Invalid analytics date range");
    }
    if (options.startDate < "1901-01-01" || options.endDate > "9997-12-31") {
        throw new Error("Analytics date out of supported bounds");
    }
    let previousStartDate;
    let previousEndDate;
    if (compare === "yoy") {
        previousStartDate = (0, businessDateHelpers_1.shiftBusinessDateYears)(options.startDate, -1);
        previousEndDate = (0, businessDateHelpers_1.shiftBusinessDateYears)(options.endDate, -1);
    }
    else {
        const monthSpan = (0, businessDateHelpers_1.fullCalendarMonthSpan)(options.startDate, options.endDate);
        if (monthSpan !== null) {
            const prevStartMonth = (0, businessDateHelpers_1.shiftBusinessMonth)(options.startDate.slice(0, 7), -monthSpan);
            const prevEndMonth = (0, businessDateHelpers_1.shiftBusinessMonth)(options.endDate.slice(0, 7), -monthSpan);
            previousStartDate = (0, businessDateHelpers_1.businessMonthDateRange)(prevStartMonth).startDate;
            previousEndDate = (0, businessDateHelpers_1.businessMonthDateRange)(prevEndMonth).endDate;
        }
        else {
            previousStartDate = (0, businessDateHelpers_1.shiftBusinessDateKey)(options.startDate, -range.days);
            previousEndDate = (0, businessDateHelpers_1.shiftBusinessDateKey)(options.startDate, -1);
        }
    }
    const prevRange = (0, businessDateHelpers_1.businessDateRangeBounds)(previousStartDate, previousEndDate);
    if (!prevRange)
        throw new Error("Invalid comparison date range");
    const month = options.startDate.slice(0, 7);
    const previousMonth = previousStartDate.slice(0, 7);
    const nextMonth = (0, businessDateHelpers_1.shiftBusinessMonth)(options.endDate.slice(0, 7), 1);
    const nextMonthBounds = (0, businessDateHelpers_1.businessMonthBounds)(nextMonth);
    const outlookEnd = new Date(Math.max(range.end.getTime() + 90 * businessDateHelpers_1.BUSINESS_DAY_MS, nextMonthBounds.end.getTime()));
    return {
        startDate: options.startDate,
        endDate: options.endDate,
        start: range.start,
        end: range.end,
        days: range.days,
        compare,
        preset: options.preset ?? ((0, businessDateHelpers_1.fullCalendarMonthSpan)(options.startDate, options.endDate) === 1 ? "month" : "custom"),
        previousStartDate,
        previousEndDate,
        previousStart: prevRange.start,
        previousEnd: prevRange.end,
        previousDays: prevRange.days,
        month,
        previousMonth,
        nextMonth,
        nextMonthBounds,
        outlookEnd,
    };
};
exports.resolveAnalyticsPeriod = resolveAnalyticsPeriod;
/** Precomputes unique occupied room IDs per Bangkok day across all needed windows in one pass. */
const buildOccupiedRoomsIndex = (records, windows) => {
    const occupiedByDay = new Map();
    for (const record of records) {
        if (!(0, occupancyHelpers_1.bookingKeepsRoomForOccupancy)(record))
            continue;
        const endDateOverride = record.status === "checkedOut" ? record.checkout?.reservationEndDate : undefined;
        const overrideMs = endDateOverride
            ? Date.parse(`${endDateOverride}T00:00:00+07:00`)
            : null;
        for (const roomStay of record.roomStays || []) {
            const stayStart = (0, occupancyHelpers_1.assignmentBoundary)(roomStay.from);
            const plannedEnd = (0, occupancyHelpers_1.assignmentBoundary)(roomStay.to);
            const stayEnd = overrideMs !== null ? new Date(Math.min(plannedEnd.getTime(), overrideMs)) : plannedEnd;
            if (stayEnd <= stayStart)
                continue;
            const roomIds = (0, roomStayHelpers_1.getRoomStayRoomIds)(roomStay);
            if (roomIds.length === 0)
                continue;
            for (const window of windows) {
                if (stayStart >= window.end || stayEnd <= window.start)
                    continue;
                const clampedStart = new Date(Math.max((0, businessDateHelpers_1.businessDateStart)(stayStart).getTime(), window.start.getTime()));
                const clampedEndMs = Math.min(stayEnd.getTime(), window.end.getTime());
                for (let dayMs = clampedStart.getTime(); dayMs < clampedEndMs; dayMs += businessDateHelpers_1.BUSINESS_DAY_MS) {
                    const dayEndMs = dayMs + businessDateHelpers_1.BUSINESS_DAY_MS;
                    if (stayStart.getTime() >= dayEndMs || stayEnd.getTime() <= dayMs)
                        continue;
                    const key = (0, businessDateHelpers_1.businessDateKey)(new Date(dayMs));
                    let set = occupiedByDay.get(key);
                    if (!set) {
                        set = new Set();
                        occupiedByDay.set(key, set);
                    }
                    for (const roomId of roomIds)
                        set.add(roomId);
                }
            }
        }
    }
    return occupiedByDay;
};
const summarizeIndexedOccupancy = (occupiedByDay, start, end, roomFilter, filterCapacity = capacity) => {
    let soldBedNights = 0;
    let days = 0;
    for (let ms = start.getTime(); ms < end.getTime(); ms += businessDateHelpers_1.BUSINESS_DAY_MS) {
        days += 1;
        const key = (0, businessDateHelpers_1.businessDateKey)(new Date(ms));
        const rooms = occupiedByDay.get(key);
        if (!rooms)
            continue;
        for (const roomId of rooms) {
            if (roomFilter && !roomFilter.has(roomId))
                continue;
            soldBedNights += inventoryById.get(roomId)?.capacity ?? 0;
        }
    }
    const availableBedNights = filterCapacity * days;
    return {
        days,
        soldBedNights,
        availableBedNights,
        occupancyRate: availableBedNights > 0 ? soldBedNights / availableBedNights : 0,
    };
};
const channelSummary = (entries) => {
    const channels = new Map();
    entries.forEach((entry) => {
        const id = entry.segment.platformId;
        const channel = channels.get(id) ?? { ids: new Set(), revenue: 0, nights: 0 };
        channel.ids.add(entry.booking.bookingId);
        channel.revenue += entry.expectedRevenue;
        const plannedEnd = (0, businessDateHelpers_1.businessDateStart)(new Date(entry.segment.to));
        const checkoutEnd = entry.booking.checkout?.earlyCheckOut && entry.booking.checkout.checkedOutAt
            ? (0, businessDateHelpers_1.businessDateStart)(new Date(entry.booking.checkout.checkedOutAt))
            : plannedEnd;
        const effectiveEnd = checkoutEnd < plannedEnd ? checkoutEnd : plannedEnd;
        channel.nights += Math.max(0, (effectiveEnd.getTime() - (0, businessDateHelpers_1.businessDateStart)(new Date(entry.segment.from)).getTime()) /
            businessDateHelpers_1.BUSINESS_DAY_MS);
        channels.set(id, channel);
    });
    return channels;
};
/** No per-room prices are recorded. Allocate mixed-inventory charges by capacity-nights. */
const allocateInventoryRevenue = (entries) => {
    const totals = { dorm: 0, private: 0, unallocated: 0 };
    const byGroup = new Map();
    entries.forEach((entry) => {
        let dorm = 0;
        let privateWeight = 0;
        const groupWeights = new Map();
        const start = new Date(entry.segment.from).getTime();
        const end = new Date(entry.segment.to).getTime();
        for (let day = start; day < end; day += businessDateHelpers_1.BUSINESS_DAY_MS) {
            const ids = new Set((entry.booking.roomStays || []).flatMap((stay) => new Date(stay.from).getTime() < Math.min(day + businessDateHelpers_1.BUSINESS_DAY_MS, end) &&
                new Date(stay.to).getTime() > day
                ? (0, roomStayHelpers_1.getRoomStayRoomIds)(stay)
                : []));
            ids.forEach((id) => {
                const room = inventoryById.get(id);
                if (!room)
                    return;
                const weight = (room.capacity * Math.min(businessDateHelpers_1.BUSINESS_DAY_MS, end - day)) / businessDateHelpers_1.BUSINESS_DAY_MS;
                if (privateIds.has(id))
                    privateWeight += weight;
                else
                    dorm += weight;
                const groupId = roomGroupForId(id);
                if (groupId)
                    groupWeights.set(groupId, (groupWeights.get(groupId) ?? 0) + weight);
            });
        }
        const total = dorm + privateWeight;
        if (!total) {
            totals.unallocated += entry.expectedRevenue;
        }
        else {
            const dormAmount = money((entry.expectedRevenue * dorm) / total);
            totals.dorm += dormAmount;
            totals.private += entry.expectedRevenue - dormAmount;
            for (const [groupId, weight] of groupWeights.entries()) {
                byGroup.set(groupId, (byGroup.get(groupId) ?? 0) + (entry.expectedRevenue * weight) / total);
            }
        }
    });
    return {
        dorm: money(totals.dorm),
        private: money(totals.private),
        unallocated: money(totals.unallocated),
        byGroup: new Map(Array.from(byGroup.entries()).map(([k, v]) => [k, money(v)])),
    };
};
const summarizePaymentMethods = (summary) => {
    const totals = {
        OTA: 0,
        Cash: 0,
        Card: 0,
        Transfer: 0,
        Unpaid: 0,
    };
    for (const entry of [...summary.entries, ...summary.serviceEntries]) {
        for (const method of PAID_METHODS) {
            totals[method] += entry.paymentAmounts[method] ?? 0;
        }
    }
    return totals;
};
const summarizeServices = (summary) => {
    const map = new Map();
    for (const entry of summary.serviceEntries) {
        const type = entry.transaction.type;
        const item = map.get(type) ?? { count: 0, revenue: 0 };
        item.count += 1;
        item.revenue += entry.expectedRevenue;
        map.set(type, item);
    }
    return map;
};
const summarizeRoomBlocks = (blocks, start, end) => {
    const byReason = new Map();
    let totalBlockedBedNights = 0;
    for (const block of blocks) {
        const blockStart = (0, occupancyHelpers_1.assignmentBoundary)(new Date(block.from));
        const plannedEnd = (0, occupancyHelpers_1.assignmentBoundary)(new Date(block.to));
        const releasedEnd = block.releasedAt ? (0, businessDateHelpers_1.businessDateStart)(new Date(block.releasedAt)) : plannedEnd;
        const effectiveEnd = releasedEnd < plannedEnd ? releasedEnd : plannedEnd;
        if (effectiveEnd <= blockStart || blockStart >= end || effectiveEnd <= start)
            continue;
        const roomIds = Array.from(new Set([
            ...(block.roomIds ?? []),
            ...(block.roomId ? [block.roomId] : []),
        ]));
        const blockCapacity = roomIds.reduce((sum, id) => sum + (inventoryById.get(id)?.capacity ?? 0), 0);
        if (blockCapacity <= 0)
            continue;
        const overlapStart = Math.max((0, businessDateHelpers_1.businessDateStart)(blockStart).getTime(), start.getTime());
        const overlapEnd = Math.min(effectiveEnd.getTime(), end.getTime());
        const nights = Math.max(0, Math.round((overlapEnd - overlapStart) / businessDateHelpers_1.BUSINESS_DAY_MS));
        if (nights <= 0)
            continue;
        const bedNights = nights * blockCapacity;
        const reasonType = block.reasonType ?? "other";
        byReason.set(reasonType, (byReason.get(reasonType) ?? 0) + bedNights);
        totalBlockedBedNights += bedNights;
    }
    return {
        totalBlockedBedNights,
        byReason: Array.from(byReason.entries())
            .map(([reasonType, bedNights]) => ({
            reasonType,
            label: ROOM_BLOCK_LABELS[reasonType] ?? reasonType,
            bedNights,
        }))
            .sort((a, b) => b.bedNights - a.bedNights),
    };
};
const isStandaloneRecord = (record) => Boolean(record.saleId);
const buildDailyRevenueMaps = (summary) => {
    const revenue = new Map();
    const collected = new Map();
    const unpaid = new Map();
    const roomRevenue = new Map();
    for (const entry of summary.entries) {
        const key = (0, businessDateHelpers_1.businessDateKey)(entry.start);
        revenue.set(key, (revenue.get(key) ?? 0) + entry.expectedRevenue);
        collected.set(key, (collected.get(key) ?? 0) + entry.collectedRevenue);
        unpaid.set(key, (unpaid.get(key) ?? 0) + entry.unpaidRevenue);
        roomRevenue.set(key, (roomRevenue.get(key) ?? 0) + entry.expectedRevenue);
    }
    for (const entry of summary.serviceEntries) {
        const key = (0, businessDateHelpers_1.businessDateKey)(entry.start);
        revenue.set(key, (revenue.get(key) ?? 0) + entry.expectedRevenue);
        collected.set(key, (collected.get(key) ?? 0) + entry.collectedRevenue);
        unpaid.set(key, (unpaid.get(key) ?? 0) + entry.unpaidRevenue);
    }
    return { revenue, collected, unpaid, roomRevenue };
};
const buildRangeAnalytics = (records, blocks, options, now = new Date()) => {
    const period = (0, exports.resolveAnalyticsPeriod)(options);
    const { startDate, endDate, start, end, days, compare, preset, previousStartDate, previousEndDate, previousStart, previousEnd, month, previousMonth, nextMonth, nextMonthBounds, outlookEnd, } = period;
    const summary = (0, expectedStayRevenueHelpers_1.summarizeExpectedStayRevenue)(records, start, end);
    const previous = (0, expectedStayRevenueHelpers_1.summarizeExpectedStayRevenue)(records, previousStart, previousEnd);
    const occupiedByDay = buildOccupiedRoomsIndex(records, [
        { start, end: outlookEnd },
        { start: previousStart, end: previousEnd },
    ]);
    const occupancy = summarizeIndexedOccupancy(occupiedByDay, start, end);
    const priorOccupancy = summarizeIndexedOccupancy(occupiedByDay, previousStart, previousEnd);
    const roomRevenue = money(summary.entries.reduce((sum, entry) => sum + entry.expectedRevenue, 0));
    const priorRoomRevenue = money(previous.entries.reduce((sum, entry) => sum + entry.expectedRevenue, 0));
    const serviceRevenue = money(summary.serviceEntries.reduce((sum, entry) => sum + entry.expectedRevenue, 0));
    const revpab = occupancy.availableBedNights > 0 ? money(roomRevenue / occupancy.availableBedNights) : 0;
    const priorRevpab = priorOccupancy.availableBedNights > 0
        ? money(priorRoomRevenue / priorOccupancy.availableBedNights)
        : 0;
    const adr = occupancy.soldBedNights > 0 ? money(roomRevenue / occupancy.soldBedNights) : 0;
    const priorAdr = priorOccupancy.soldBedNights > 0 ? money(priorRoomRevenue / priorOccupancy.soldBedNights) : 0;
    const collectedRevenue = money(summary.collectedRevenue);
    const priorCollectedRevenue = money(previous.collectedRevenue);
    const collectionRate = summary.expectedStayRevenue > 0
        ? percent(summary.collectedRevenue / summary.expectedStayRevenue)
        : 0;
    const currentDaily = buildDailyRevenueMaps(summary);
    const previousDaily = buildDailyRevenueMaps(previous);
    // Daily trend for current range
    const dailyTrend = [];
    const dowAgg = Array.from({ length: 7 }, () => ({
        occupancySum: 0,
        revenueSum: 0,
        sampleDays: 0,
    }));
    for (let time = start.getTime(); time < end.getTime(); time += businessDateHelpers_1.BUSINESS_DAY_MS) {
        const date = new Date(time);
        const key = (0, businessDateHelpers_1.businessDateKey)(date);
        const dayOcc = percent(summarizeIndexedOccupancy(occupiedByDay, date, new Date(time + businessDateHelpers_1.BUSINESS_DAY_MS)).occupancyRate);
        const dayRev = money(currentDaily.revenue.get(key) ?? 0);
        const dayCollected = money(currentDaily.collected.get(key) ?? 0);
        const dayUnpaid = money(currentDaily.unpaid.get(key) ?? 0);
        dailyTrend.push({
            date: key,
            revenue: dayRev,
            collectedRevenue: dayCollected,
            unpaidRevenue: dayUnpaid,
            occupancy: dayOcc,
        });
        // Day-of-week index (0 = Mon .. 6 = Sun) in Bangkok date
        const [y, m, d] = key.split("-").map(Number);
        const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
        const monIdx = (utcDay + 6) % 7;
        dowAgg[monIdx].occupancySum += dayOcc;
        dowAgg[monIdx].revenueSum += dayRev;
        dowAgg[monIdx].sampleDays += 1;
    }
    // Daily series for previous range (for aligned comparison points)
    const previousDailyPoints = [];
    for (let time = previousStart.getTime(); time < previousEnd.getTime(); time += businessDateHelpers_1.BUSINESS_DAY_MS) {
        const date = new Date(time);
        const key = (0, businessDateHelpers_1.businessDateKey)(date);
        previousDailyPoints.push({
            date: key,
            revenue: money(previousDaily.revenue.get(key) ?? 0),
            occupancy: percent(summarizeIndexedOccupancy(occupiedByDay, date, new Date(time + businessDateHelpers_1.BUSINESS_DAY_MS))
                .occupancyRate),
        });
    }
    // Build monthlyTrend across months covered by [startDate, endDate]
    const monthsInSpan = [];
    let cursorMonth = startDate.slice(0, 7);
    const endMonth = endDate.slice(0, 7);
    while (cursorMonth <= endMonth) {
        monthsInSpan.push(cursorMonth);
        cursorMonth = (0, businessDateHelpers_1.shiftBusinessMonth)(cursorMonth, 1);
    }
    const prevMonthsInSpan = [];
    let prevCursorMonth = previousStartDate.slice(0, 7);
    const prevEndMonth = previousEndDate.slice(0, 7);
    while (prevCursorMonth <= prevEndMonth) {
        prevMonthsInSpan.push(prevCursorMonth);
        prevCursorMonth = (0, businessDateHelpers_1.shiftBusinessMonth)(prevCursorMonth, 1);
    }
    const monthlyTrend = monthsInSpan.map((mKey, index) => {
        const mBounds = (0, businessDateHelpers_1.businessMonthBounds)(mKey);
        const mStart = new Date(Math.max(mBounds.start.getTime(), start.getTime()));
        const mEnd = new Date(Math.min(mBounds.end.getTime(), end.getTime()));
        const mOcc = summarizeIndexedOccupancy(occupiedByDay, mStart, mEnd);
        let mRev = 0;
        let mCol = 0;
        let mUnpaid = 0;
        let mRoomRev = 0;
        for (let t = mStart.getTime(); t < mEnd.getTime(); t += businessDateHelpers_1.BUSINESS_DAY_MS) {
            const k = (0, businessDateHelpers_1.businessDateKey)(new Date(t));
            mRev += currentDaily.revenue.get(k) ?? 0;
            mCol += currentDaily.collected.get(k) ?? 0;
            mUnpaid += currentDaily.unpaid.get(k) ?? 0;
            mRoomRev += currentDaily.roomRevenue.get(k) ?? 0;
        }
        const mBookingIds = new Set(summary.entries
            .filter((e) => e.start >= mStart && e.start < mEnd)
            .map((e) => e.booking.bookingId));
        const prevKey = prevMonthsInSpan[index] ?? null;
        let prevRev = null;
        let prevOccPct = null;
        if (prevKey) {
            const pBounds = (0, businessDateHelpers_1.businessMonthBounds)(prevKey);
            const pStart = new Date(Math.max(pBounds.start.getTime(), previousStart.getTime()));
            const pEnd = new Date(Math.min(pBounds.end.getTime(), previousEnd.getTime()));
            if (pEnd > pStart) {
                let pSum = 0;
                for (let t = pStart.getTime(); t < pEnd.getTime(); t += businessDateHelpers_1.BUSINESS_DAY_MS) {
                    pSum += previousDaily.revenue.get((0, businessDateHelpers_1.businessDateKey)(new Date(t))) ?? 0;
                }
                prevRev = money(pSum);
                prevOccPct = percent(summarizeIndexedOccupancy(occupiedByDay, pStart, pEnd).occupancyRate);
            }
        }
        return {
            month: mKey,
            revenue: money(mRev),
            collectedRevenue: money(mCol),
            unpaidRevenue: money(mUnpaid),
            occupancy: percent(mOcc.occupancyRate),
            revpab: mOcc.availableBedNights > 0 ? money(mRoomRev / mOcc.availableBedNights) : 0,
            adr: mOcc.soldBedNights > 0 ? money(mRoomRev / mOcc.soldBedNights) : 0,
            bookings: mBookingIds.size,
            previousMonth: prevKey,
            previousRevenue: prevRev,
            previousOccupancy: prevOccPct,
        };
    });
    // Adaptive trendSeries (day <= 45d, week <= 120d, month > 120d)
    const granularity = days <= 45 ? "day" : days <= 120 ? "week" : "month";
    const trendPoints = (() => {
        if (granularity === "day") {
            return dailyTrend.map((day, idx) => ({
                key: day.date,
                label: day.date,
                startDate: day.date,
                endDate: day.date,
                revenue: day.revenue,
                collectedRevenue: day.collectedRevenue,
                unpaidRevenue: day.unpaidRevenue,
                occupancy: day.occupancy,
                previousRevenue: previousDailyPoints[idx]?.revenue ?? null,
                previousOccupancy: previousDailyPoints[idx]?.occupancy ?? null,
            }));
        }
        if (granularity === "month") {
            return monthlyTrend.map((m) => {
                const range = (0, businessDateHelpers_1.businessMonthDateRange)(m.month);
                return {
                    key: m.month,
                    label: m.month,
                    startDate: range.startDate < startDate ? startDate : range.startDate,
                    endDate: range.endDate > endDate ? endDate : range.endDate,
                    revenue: m.revenue,
                    collectedRevenue: m.collectedRevenue,
                    unpaidRevenue: m.unpaidRevenue,
                    occupancy: m.occupancy,
                    previousRevenue: m.previousRevenue,
                    previousOccupancy: m.previousOccupancy,
                };
            });
        }
        // Weekly buckets (7-day chunks)
        const buckets = [];
        for (let i = 0; i < dailyTrend.length; i += 7) {
            const slice = dailyTrend.slice(i, i + 7);
            const prevSlice = previousDailyPoints.slice(i, i + 7);
            const rev = money(slice.reduce((s, d) => s + d.revenue, 0));
            const col = money(slice.reduce((s, d) => s + d.collectedRevenue, 0));
            const unp = money(slice.reduce((s, d) => s + d.unpaidRevenue, 0));
            const occ = Number((slice.reduce((s, d) => s + d.occupancy, 0) / slice.length).toFixed(2));
            const prevRev = prevSlice.length > 0 ? money(prevSlice.reduce((s, d) => s + d.revenue, 0)) : null;
            const prevOcc = prevSlice.length > 0
                ? Number((prevSlice.reduce((s, d) => s + d.occupancy, 0) / prevSlice.length).toFixed(2))
                : null;
            buckets.push({
                key: slice[0].date,
                label: slice[0].date,
                startDate: slice[0].date,
                endDate: slice[slice.length - 1].date,
                revenue: rev,
                collectedRevenue: col,
                unpaidRevenue: unp,
                occupancy: occ,
                previousRevenue: prevRev,
                previousOccupancy: prevOcc,
            });
        }
        return buckets;
    })();
    // Channel summary + cancellations/no-shows by channel
    const currentChannels = channelSummary(summary.entries);
    const priorChannels = channelSummary(previous.entries);
    const realBookingsInRange = records.filter((record) => !isStandaloneRecord(record) &&
        !record.voided &&
        record.checkIn &&
        new Date(record.checkIn) >= start &&
        new Date(record.checkIn) < end);
    const channelStatusCounts = new Map();
    for (const b of realBookingsInRange) {
        const id = b.platformId || "WALK";
        const bucket = channelStatusCounts.get(id) ?? { total: 0, cancelled: 0, noShow: 0 };
        bucket.total += 1;
        if (b.status === "cancelled")
            bucket.cancelled += 1;
        if (b.status === "noShow")
            bucket.noShow += 1;
        channelStatusCounts.set(id, bucket);
    }
    const channels = [...new Set([...Object.keys(channelNames), ...currentChannels.keys()])].map((id) => {
        const channel = currentChannels.get(id);
        const priorChannel = priorChannels.get(id);
        const bookings = channel?.ids.size ?? 0;
        const rev = money(channel?.revenue ?? 0);
        const prevRev = money(priorChannel?.revenue ?? 0);
        const nights = channel?.nights ?? 0;
        const statusCounts = channelStatusCounts.get(id) ?? { total: 0, cancelled: 0, noShow: 0 };
        const cancellationRate = statusCounts.total > 0
            ? percent((statusCounts.cancelled + statusCounts.noShow) / statusCounts.total)
            : 0;
        return {
            id,
            name: channelNames[id] ?? id,
            bookings,
            revenue: rev,
            previousRevenue: prevRev,
            revenueChange: (0, exports.percentageChange)(rev, prevRev),
            averageNights: bookings ? Number((nights / bookings).toFixed(1)) : 0,
            adr: nights > 0 ? money(rev / nights) : 0,
            change: (0, exports.percentageChange)(bookings, priorChannel?.ids.size ?? 0),
            cancellations: statusCounts.cancelled,
            noShows: statusCounts.noShow,
            cancellationRate,
        };
    });
    // Inventory (Dorm vs Private) & Room Groups
    const allocated = allocateInventoryRevenue(summary.entries);
    const priorAllocated = allocateInventoryRevenue(previous.entries);
    const inventoryPerformance = ["dorm", "private"].map((id) => {
        const rooms = inventory.filter((room) => privateIds.has(room.id) === (id === "private"));
        const roomSet = new Set(rooms.map((r) => r.id));
        const groupCap = rooms.reduce((s, r) => s + r.capacity, 0);
        const current = summarizeIndexedOccupancy(occupiedByDay, start, end, roomSet, groupCap);
        const prior = summarizeIndexedOccupancy(occupiedByDay, previousStart, previousEnd, roomSet, groupCap);
        const availableNights = id === "private" ? rooms.length * current.days : current.availableBedNights;
        const priorAvailableNights = id === "private" ? rooms.length * prior.days : prior.availableBedNights;
        const rate = availableNights > 0 ? money(allocated[id] / availableNights) : 0;
        const priorRate = priorAvailableNights > 0 ? money(priorAllocated[id] / priorAvailableNights) : 0;
        const invAdr = current.soldBedNights > 0 ? money(allocated[id] / current.soldBedNights) : 0;
        const trend = dailyTrend.map((day) => {
            const dayStart = new Date(`${day.date}T00:00:00+07:00`);
            return {
                date: day.date,
                value: percent(summarizeIndexedOccupancy(occupiedByDay, dayStart, new Date(dayStart.getTime() + businessDateHelpers_1.BUSINESS_DAY_MS), roomSet, groupCap).occupancyRate),
            };
        });
        return {
            id,
            name: id === "private" ? "Private Room" : "Dormitory",
            occupancy: percent(current.occupancyRate),
            revenue: allocated[id],
            rateLabel: id === "private" ? "RevPAR" : "RevPAB",
            rate,
            adr: invAdr,
            soldBedNights: current.soldBedNights,
            availableBedNights: current.availableBedNights,
            changes: [
                Number((percent(current.occupancyRate) - percent(prior.occupancyRate)).toFixed(1)),
                (0, exports.percentageChange)(allocated[id], priorAllocated[id]),
                (0, exports.percentageChange)(rate, priorRate),
            ],
            trend,
        };
    });
    const roomGroups = ROOM_GROUPS.map((group) => {
        const current = summarizeIndexedOccupancy(occupiedByDay, start, end, group.roomIds, group.capacity);
        const prior = summarizeIndexedOccupancy(occupiedByDay, previousStart, previousEnd, group.roomIds, group.capacity);
        const rev = allocated.byGroup.get(group.id) ?? 0;
        const availableUnits = group.category === "private" ? group.rooms.length * current.days : current.availableBedNights;
        const rate = availableUnits > 0 ? money(rev / availableUnits) : 0;
        const groupAdr = current.soldBedNights > 0 ? money(rev / current.soldBedNights) : 0;
        return {
            id: group.id,
            name: group.name,
            category: group.category,
            capacity: group.capacity,
            roomCount: group.rooms.length,
            soldBedNights: current.soldBedNights,
            availableBedNights: current.availableBedNights,
            occupancy: percent(current.occupancyRate),
            previousOccupancy: percent(prior.occupancyRate),
            occupancyChange: Number((percent(current.occupancyRate) - percent(prior.occupancyRate)).toFixed(1)),
            revenue: rev,
            rateLabel: group.category === "private" ? "RevPAR" : "RevPAB",
            rate,
            adr: groupAdr,
        };
    });
    // Revenue groups (existing breakdown)
    const serviceTours = summary.serviceEntries
        .filter((entry) => TOUR_SERVICE_TYPES.has(entry.transaction.type))
        .reduce((sum, entry) => sum + entry.expectedRevenue, 0);
    const baseCharges = (kind) => money(summary.entries
        .filter((entry) => entry.segment.kind === kind)
        .reduce((sum, entry) => sum +
        entry.grossRevenue -
        entry.chargeAdjustments.reduce((total, adjustment) => total + adjustment.amount, 0), 0));
    const chargeAdjustments = summary.entries.reduce((sum, entry) => sum + entry.chargeAdjustments.reduce((total, adjustment) => total + adjustment.amount, 0), 0);
    const revenueGroups = [
        { label: "Accommodation", amount: baseCharges("original"), color: "#67cbd5", groupKey: "roomCharge-original" },
        { label: "Extensions (Extra Nights)", amount: baseCharges("extension"), color: "#94d4ef", groupKey: "roomCharge-extension" },
        { label: "Slow Boat / Tours", amount: money(serviceTours), color: "#f7c782", groupKey: null },
        { label: "Other Services", amount: money(summary.grossServiceRevenue - serviceTours), color: "#b7a1e8", groupKey: null },
        { label: "Refunds / Adjustments", amount: money(chargeAdjustments - summary.reductions), color: "#e791b1", groupKey: null },
    ];
    // Payment methods mix
    const currentPayments = summarizePaymentMethods(summary);
    const priorPayments = summarizePaymentMethods(previous);
    const totalPaymentsAmount = PAID_METHODS.reduce((s, m) => s + Math.max(0, currentPayments[m]), 0);
    const paymentMethods = PAID_METHODS.map((method) => {
        const amount = money(currentPayments[method]);
        const previousAmount = money(priorPayments[method]);
        return {
            method,
            amount,
            share: totalPaymentsAmount > 0 ? percent(Math.max(0, amount) / totalPaymentsAmount) : 0,
            previousAmount,
            change: (0, exports.percentageChange)(amount, previousAmount),
        };
    });
    // Itemized services & extras breakdown
    const currentServices = summarizeServices(summary);
    const priorServices = summarizeServices(previous);
    const totalServicesRev = Array.from(currentServices.values()).reduce((s, v) => s + v.revenue, 0);
    const serviceBreakdown = Array.from(currentServices.entries())
        .map(([type, stats]) => {
        const meta = SERVICE_META[type] ?? { label: type, category: "extras" };
        const rev = money(stats.revenue);
        const prevRev = money(priorServices.get(type)?.revenue ?? 0);
        return {
            type,
            label: meta.label,
            category: meta.category,
            count: stats.count,
            revenue: rev,
            share: totalServicesRev > 0 ? percent(rev / totalServicesRev) : 0,
            previousRevenue: prevRev,
            change: (0, exports.percentageChange)(rev, prevRev),
        };
    })
        .sort((a, b) => b.revenue - a.revenue);
    // Booking behavior & guest origins (privacy-safe aggregates only)
    const activeBookingIds = new Set(summary.entries.map((e) => e.booking.bookingId));
    const priorBookingIds = new Set(previous.entries.map((e) => e.booking.bookingId));
    const totalNights = Array.from(currentChannels.values()).reduce((s, c) => s + c.nights, 0);
    let cancelledCount = 0;
    let noShowCount = 0;
    let earlyCheckoutCount = 0;
    let extensionCount = 0;
    let leadTimeSum = 0;
    let leadTimeSamples = 0;
    let losSum = 0;
    let losSamples = 0;
    const losBuckets = { "1 night": 0, "2–3 nights": 0, "4–6 nights": 0, "7+ nights": 0 };
    const nationalityCounts = new Map();
    let recordedNationalityCount = 0;
    let activeCheckInCount = 0;
    for (const b of realBookingsInRange) {
        if (b.status === "cancelled") {
            cancelledCount += 1;
            continue;
        }
        if (b.status === "noShow") {
            noShowCount += 1;
            continue;
        }
        activeCheckInCount += 1;
        if (b.checkout?.earlyCheckOut)
            earlyCheckoutCount += 1;
        if ((b.commercialSegments || []).some((seg) => seg.kind === "extension")) {
            extensionCount += 1;
        }
        const createdAtValue = b.createdAt ??
            b.commercialSegments?.[0]?.createdAt;
        if (createdAtValue && b.checkIn) {
            const createdDay = (0, businessDateHelpers_1.businessDateStart)(new Date(createdAtValue)).getTime();
            const checkInDay = (0, businessDateHelpers_1.businessDateStart)(new Date(b.checkIn)).getTime();
            const leadDays = Math.max(0, Math.round((checkInDay - createdDay) / businessDateHelpers_1.BUSINESS_DAY_MS));
            leadTimeSum += leadDays;
            leadTimeSamples += 1;
        }
        if (b.checkIn && b.checkOut) {
            const nights = Math.max(1, Math.round(((0, businessDateHelpers_1.businessDateStart)(new Date(b.checkOut)).getTime() -
                (0, businessDateHelpers_1.businessDateStart)(new Date(b.checkIn)).getTime()) /
                businessDateHelpers_1.BUSINESS_DAY_MS));
            losSum += nights;
            losSamples += 1;
            if (nights <= 1)
                losBuckets["1 night"] += 1;
            else if (nights <= 3)
                losBuckets["2–3 nights"] += 1;
            else if (nights <= 6)
                losBuckets["4–6 nights"] += 1;
            else
                losBuckets["7+ nights"] += 1;
        }
        const rawNat = b.passport?.nationality;
        if (typeof rawNat === "string" && rawNat.trim()) {
            const normalized = rawNat.trim().toUpperCase();
            nationalityCounts.set(normalized, (nationalityCounts.get(normalized) ?? 0) + 1);
            recordedNationalityCount += 1;
        }
    }
    const totalRangeBookings = realBookingsInRange.length;
    const bookingBehavior = {
        totalBookings: activeBookingIds.size,
        checkInBookings: activeCheckInCount,
        cancelledCount,
        noShowCount,
        cancellationRate: totalRangeBookings > 0 ? percent(cancelledCount / totalRangeBookings) : 0,
        noShowRate: totalRangeBookings > 0 ? percent(noShowCount / totalRangeBookings) : 0,
        extensionCount,
        extensionRate: activeCheckInCount > 0 ? percent(extensionCount / activeCheckInCount) : 0,
        earlyCheckoutCount,
        avgLeadTimeDays: leadTimeSamples > 0 ? Number((leadTimeSum / leadTimeSamples).toFixed(1)) : 0,
        avgLengthOfStay: losSamples > 0 ? Number((losSum / losSamples).toFixed(1)) : 0,
        lengthOfStayDistribution: ["1 night", "2–3 nights", "4–6 nights", "7+ nights"].map((bucket) => ({
            bucket,
            count: losBuckets[bucket],
            share: losSamples > 0 ? percent(losBuckets[bucket] / losSamples) : 0,
        })),
    };
    const sortedNationalities = Array.from(nationalityCounts.entries()).sort((a, b) => b[1] - a[1]);
    const topNationalities = sortedNationalities.slice(0, 10).map(([countryCode, count]) => ({
        countryCode,
        count,
        share: recordedNationalityCount > 0 ? percent(count / recordedNationalityCount) : 0,
    }));
    const otherCount = sortedNationalities.slice(10).reduce((s, [, c]) => s + c, 0);
    if (otherCount > 0) {
        topNationalities.push({
            countryCode: "OTHER",
            count: otherCount,
            share: recordedNationalityCount > 0 ? percent(otherCount / recordedNationalityCount) : 0,
        });
    }
    const guestOrigins = {
        recordedCount: recordedNationalityCount,
        totalCount: activeCheckInCount,
        topCountries: topNationalities,
    };
    // Day-of-week patterns
    const dayOfWeek = DAY_OF_WEEK_LABELS.map((label, idx) => ({
        dayIndex: idx,
        label,
        avgOccupancy: dowAgg[idx].sampleDays > 0
            ? Number((dowAgg[idx].occupancySum / dowAgg[idx].sampleDays).toFixed(2))
            : 0,
        avgRevenue: dowAgg[idx].sampleDays > 0 ? money(dowAgg[idx].revenueSum / dowAgg[idx].sampleDays) : 0,
        sampleDays: dowAgg[idx].sampleDays,
    }));
    // Forward outlook (anchored to end of selected range)
    const outlook = [
        { title: "Next Month", start: nextMonthBounds.start, end: nextMonthBounds.end },
        ...[30, 60, 90].map((windowDays) => ({
            title: `${windowDays} Days`,
            start: end,
            end: new Date(end.getTime() + windowDays * businessDateHelpers_1.BUSINESS_DAY_MS),
        })),
    ].map((window) => {
        const totalDays = (window.end.getTime() - window.start.getTime()) / businessDateHelpers_1.BUSINESS_DAY_MS;
        const bars = Array.from({ length: 7 }, (_, index) => {
            const from = new Date(window.start.getTime() + Math.floor((index * totalDays) / 7) * businessDateHelpers_1.BUSINESS_DAY_MS);
            const to = new Date(window.start.getTime() + Math.floor(((index + 1) * totalDays) / 7) * businessDateHelpers_1.BUSINESS_DAY_MS);
            return percent(summarizeIndexedOccupancy(occupiedByDay, from, to).occupancyRate);
        });
        return {
            title: window.title,
            startDate: (0, businessDateHelpers_1.businessDateKey)(window.start),
            endDate: (0, businessDateHelpers_1.businessDateKey)(new Date(window.end.getTime() - businessDateHelpers_1.BUSINESS_DAY_MS)),
            occupancy: percent(summarizeIndexedOccupancy(occupiedByDay, window.start, window.end).occupancyRate),
            bars,
        };
    });
    const roomBlocksSummary = summarizeRoomBlocks(blocks, start, end);
    return {
        month,
        previousMonth,
        nextMonth,
        period: {
            startDate,
            endDate,
            days,
            preset,
            compare,
            previousStartDate,
            previousEndDate,
        },
        generatedAt: now.toISOString(),
        capacity,
        revenueBasis: "expected-stay-revenue",
        stats: {
            stayRevenue: summary.expectedStayRevenue,
            collectedRevenue,
            collectionRate,
            outstandingBalance: summary.unpaidRevenue,
            roomRevenue,
            serviceRevenue,
            occupancy: percent(occupancy.occupancyRate),
            revpab,
            adr,
            bookingsCount: activeBookingIds.size,
            totalNights: Number(totalNights.toFixed(1)),
            forwardOccupancy: outlook[0].occupancy,
            changes: {
                stayRevenue: (0, exports.percentageChange)(summary.expectedStayRevenue, previous.expectedStayRevenue),
                collectedRevenue: (0, exports.percentageChange)(collectedRevenue, priorCollectedRevenue),
                outstandingBalance: (0, exports.percentageChange)(summary.unpaidRevenue, previous.unpaidRevenue),
                occupancy: Number((percent(occupancy.occupancyRate) - percent(priorOccupancy.occupancyRate)).toFixed(1)),
                revpab: (0, exports.percentageChange)(revpab, priorRevpab),
                adr: (0, exports.percentageChange)(adr, priorAdr),
                bookingsCount: (0, exports.percentageChange)(activeBookingIds.size, priorBookingIds.size),
            },
        },
        dailyTrend,
        trendSeries: {
            granularity,
            points: trendPoints,
        },
        monthlyTrend,
        channels,
        inventory: inventoryPerformance,
        roomGroups,
        dayOfWeek,
        roomBlocksSummary,
        unallocatedRoomRevenue: allocated.unallocated,
        revenueGroups,
        paymentMethods,
        serviceBreakdown,
        bookingBehavior,
        guestOrigins,
        totalRevenue: summary.expectedStayRevenue,
        outlook,
    };
};
exports.buildRangeAnalytics = buildRangeAnalytics;
/** Backwards-compatible single-month entry point used by existing tests and callers. */
const buildAnalytics = (records, blocks, month, now = new Date()) => {
    const range = (0, businessDateHelpers_1.businessMonthDateRange)(month);
    if (!range)
        throw new Error("Invalid analytics month");
    return (0, exports.buildRangeAnalytics)(records, blocks, { startDate: range.startDate, endDate: range.endDate, compare: "previous", preset: "month" }, now);
};
exports.buildAnalytics = buildAnalytics;
//# sourceMappingURL=analytics.js.map