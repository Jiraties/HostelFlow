"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildAnalytics = exports.buildRangeAnalytics = exports.percentageChange = exports.resolveAnalyticsPeriod = exports.MAX_ANALYTICS_RANGE_DAYS = void 0;
const roomInventory_1 = require("../config/roomInventory");
const roomStayHelpers_1 = require("../helpers/roomStayHelpers");
const expectedStayRevenueHelpers_1 = require("../helpers/expectedStayRevenueHelpers");
const canonicalRevenue_1 = require("../helpers/canonicalRevenue");
const occupancyHelpers_1 = require("../helpers/occupancyHelpers");
const businessDateHelpers_1 = require("../helpers/businessDateHelpers");
const analyticsPeriod_1 = require("../helpers/analyticsPeriod");
Object.defineProperty(exports, "MAX_ANALYTICS_RANGE_DAYS", { enumerable: true, get: function () { return analyticsPeriod_1.MAX_ANALYTICS_RANGE_DAYS; } });
Object.defineProperty(exports, "resolveAnalyticsPeriod", { enumerable: true, get: function () { return analyticsPeriod_1.resolveAnalyticsPeriod; } });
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
const ALL_PAYMENT_METHODS = ["OTA", "Cash", "Card", "Transfer", "Unpaid"];
const PAID_ONLY_METHODS = ["OTA", "Cash", "Card", "Transfer"];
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
const emptyEsrSummary = () => (0, expectedStayRevenueHelpers_1.summarizeExpectedStayRevenue)([], new Date(0), new Date(0));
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
                if (window.end <= window.start)
                    continue;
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
const summarizeIndexedOccupancy = (occupiedByDay, start, end, roomFilter, filterCapacity = capacity, roomCount = inventory.length) => {
    let soldBedNights = 0;
    let soldRoomNights = 0;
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
            soldRoomNights += 1;
        }
    }
    const availableBedNights = filterCapacity * days;
    const availableRoomNights = roomCount * days;
    return {
        days,
        soldBedNights,
        availableBedNights,
        soldRoomNights,
        availableRoomNights,
        occupancyRate: availableBedNights > 0 ? soldBedNights / availableBedNights : 0,
        roomOccupancyRate: availableRoomNights > 0 ? soldRoomNights / availableRoomNights : 0,
    };
};
const summarizeMonthOutlookMetrics = (revenue, occupancy) => ({
    totalRevenue: revenue.totalRevenue,
    collectedRevenue: revenue.collectedRevenue,
    outstandingBalance: revenue.unpaidRevenue,
    collectionRate: revenue.totalRevenue > 0 ? percent(revenue.collectedRevenue / revenue.totalRevenue) : 0,
    roomRevenue: revenue.accommodationRevenue,
    serviceRevenue: revenue.byGroup.services,
    otherRevenue: revenue.byGroup.other,
    occupancy: percent(occupancy.occupancyRate),
    adr: occupancy.soldBedNights > 0 ? money(revenue.accommodationRevenue / occupancy.soldBedNights) : 0,
    revpab: occupancy.availableBedNights > 0 ? money(revenue.accommodationRevenue / occupancy.availableBedNights) : 0,
});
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
const summarizePaymentMethods = (summary) => ({
    ...summary.canonical.paymentAmounts,
});
const summarizeServices = (summary) => {
    const map = new Map();
    for (const entry of summary.canonical.entries) {
        if (entry.group !== "services")
            continue;
        const type = entry.transactionType;
        const item = map.get(type) ?? { count: 0, satang: 0 };
        item.count += 1;
        item.satang += entry.amountSatang;
        map.set(type, item);
    }
    return new Map(Array.from(map.entries()).map(([type, item]) => [
        type,
        { count: item.count, revenue: (0, canonicalRevenue_1.fromSatang)(item.satang) },
    ]));
};
const summarizeRoomBlocks = (blocks, start, end) => {
    const byReason = new Map();
    let totalBlockedBedNights = 0;
    if (end <= start)
        return { totalBlockedBedNights: 0, byReason: [] };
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
    const revenueSatang = new Map();
    const collectedSatang = new Map();
    const unpaidSatang = new Map();
    const roomRevenueSatang = new Map();
    for (const entry of summary.canonical.entries) {
        const key = entry.revenueDateKey;
        revenueSatang.set(key, (revenueSatang.get(key) ?? 0) + entry.amountSatang);
        collectedSatang.set(key, (collectedSatang.get(key) ?? 0) + entry.collectedSatang);
        unpaidSatang.set(key, (unpaidSatang.get(key) ?? 0) + entry.unpaidSatang);
        if (entry.group === "accommodation" || (entry.group === "adjustments" && Boolean(entry.segment))) {
            roomRevenueSatang.set(key, (roomRevenueSatang.get(key) ?? 0) + entry.amountSatang);
        }
    }
    const toBahtMap = (satangMap) => new Map(Array.from(satangMap.entries()).map(([key, val]) => [key, (0, canonicalRevenue_1.fromSatang)(val)]));
    return {
        revenue: toBahtMap(revenueSatang),
        collected: toBahtMap(collectedSatang),
        unpaid: toBahtMap(unpaidSatang),
        roomRevenue: toBahtMap(roomRevenueSatang),
    };
};
const summarizeBookingBehavior = (records, summary, start, end) => {
    const realBookingsInRange = end <= start
        ? []
        : records.filter((record) => !isStandaloneRecord(record) &&
            !record.voided &&
            record.checkIn &&
            new Date(record.checkIn) >= start &&
            new Date(record.checkIn) < end);
    const channelStatusCounts = new Map();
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
        const pid = b.platformId || "WALK";
        const bucket = channelStatusCounts.get(pid) ?? { total: 0, cancelled: 0, noShow: 0 };
        bucket.total += 1;
        if (b.status === "cancelled") {
            bucket.cancelled += 1;
            cancelledCount += 1;
            channelStatusCounts.set(pid, bucket);
            continue;
        }
        if (b.status === "noShow") {
            bucket.noShow += 1;
            noShowCount += 1;
            channelStatusCounts.set(pid, bucket);
            continue;
        }
        channelStatusCounts.set(pid, bucket);
        activeCheckInCount += 1;
        if (b.checkout?.earlyCheckOut)
            earlyCheckoutCount += 1;
        if ((b.commercialSegments || []).some((seg) => seg.kind === "extension")) {
            extensionCount += 1;
        }
        const bookedAt = b.createdAt ??
            (b.commercialSegments || []).find((seg) => seg.kind === "original")?.createdAt;
        if (bookedAt && b.checkIn) {
            const createdDay = (0, businessDateHelpers_1.businessDateStart)(new Date(bookedAt)).getTime();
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
    const activeBookingIds = new Set(summary.entries.map((e) => e.booking.bookingId));
    const totalRangeBookings = realBookingsInRange.length;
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
    return {
        activeBookingIds,
        channelStatusCounts,
        bookingBehavior: {
            totalBookings: activeBookingIds.size,
            checkInBookings: activeCheckInCount,
            totalAttempts: totalRangeBookings,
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
        },
        guestOrigins: {
            recordedCount: recordedNationalityCount,
            totalCount: activeCheckInCount,
            completenessRate: activeCheckInCount > 0 ? percent(recordedNationalityCount / activeCheckInCount) : 0,
            topCountries: topNationalities,
        },
    };
};
const buildRangeAnalytics = (records, blocks, options, now = new Date()) => {
    const period = (0, analyticsPeriod_1.resolveAnalyticsPeriod)(options, now);
    const { preset, today, latestCompletedDay, requestedStartDate, requestedEndDate, requestedStart, requestedEnd, requestedDays, hasCompletedDays, isCappedAtCompletedDay, startDate, endDate, start, end, days, hasFuturePortion, futureStartDate, futureEndDate, futureStart, futureEnd, futureDays, compare, previousStartDate, previousEndDate, previousStart, previousEnd, previousDays, isCurrentMonthOutlook, monthOutlookComparison, month, previousMonth, nextMonth, nextMonthBounds, liveCurrentMonth, liveOutlookEnd, legacyOutlookEnd, } = period;
    const summary = hasCompletedDays
        ? (0, expectedStayRevenueHelpers_1.summarizeExpectedStayRevenue)(records, start, end)
        : emptyEsrSummary();
    const comparisonEnabled = compare !== "none" && hasCompletedDays && previousStart && previousEnd;
    const previous = comparisonEnabled
        ? (0, expectedStayRevenueHelpers_1.summarizeExpectedStayRevenue)(records, previousStart, previousEnd)
        : emptyEsrSummary();
    const futureSummary = hasFuturePortion && futureStart && futureEnd
        ? (0, expectedStayRevenueHelpers_1.summarizeExpectedStayRevenue)(records, futureStart, futureEnd)
        : emptyEsrSummary();
    const liveCurrentMonthStart = (0, businessDateHelpers_1.businessMonthBounds)(liveCurrentMonth).start;
    const occupancyWindows = [
        { start: requestedStart, end: legacyOutlookEnd },
        { start: liveCurrentMonthStart, end: liveOutlookEnd },
    ];
    if (monthOutlookComparison) {
        occupancyWindows.push(monthOutlookComparison);
    }
    else if (comparisonEnabled && previousStart && previousEnd) {
        occupancyWindows.push({ start: previousStart, end: previousEnd });
    }
    const occupiedByDay = buildOccupiedRoomsIndex(records, occupancyWindows);
    const previousOutlook = monthOutlookComparison
        ? (() => {
            const { month: comparisonMonth, start: comparisonStart, end: comparisonEnd } = monthOutlookComparison;
            const revenue = (0, canonicalRevenue_1.summarizeCanonicalRevenue)(records, comparisonStart, comparisonEnd);
            const occupancy = summarizeIndexedOccupancy(occupiedByDay, comparisonStart, comparisonEnd);
            return revenue.entries.length || occupancy.soldBedNights
                ? { month: comparisonMonth, ...summarizeMonthOutlookMetrics(revenue, occupancy) }
                : null;
        })()
        : null;
    const monthOutlook = isCurrentMonthOutlook
        ? {
            ...summarizeMonthOutlookMetrics((0, canonicalRevenue_1.summarizeCanonicalRevenue)(records, requestedStart, requestedEnd), summarizeIndexedOccupancy(occupiedByDay, requestedStart, requestedEnd)),
            previous: previousOutlook,
        }
        : null;
    const occupancy = hasCompletedDays
        ? summarizeIndexedOccupancy(occupiedByDay, start, end)
        : {
            days: 0,
            soldBedNights: 0,
            availableBedNights: 0,
            soldRoomNights: 0,
            availableRoomNights: 0,
            occupancyRate: 0,
            roomOccupancyRate: 0,
        };
    const priorOccupancy = comparisonEnabled && previousStart && previousEnd
        ? summarizeIndexedOccupancy(occupiedByDay, previousStart, previousEnd)
        : {
            days: 0,
            soldBedNights: 0,
            availableBedNights: 0,
            soldRoomNights: 0,
            availableRoomNights: 0,
            occupancyRate: 0,
            roomOccupancyRate: 0,
        };
    // ADR & RevPAB strictly use net accommodation revenue (original + extensions + room adjustments - room refunds/write-offs).
    // No-show/cancellation fees, card surcharges, cash rounding, and services are excluded from accommodation KPIs.
    const roomRevenue = summary.canonical.accommodationRevenue;
    const priorRoomRevenue = previous.canonical.accommodationRevenue;
    const serviceRevenue = summary.canonical.byGroup.services;
    const otherRevenue = summary.canonical.byGroup.other;
    const adjustmentsRevenue = summary.canonical.byGroup.adjustments;
    const noShowFeeRevenue = summary.canonical.byCategory.no_show_fee;
    const cancellationFeeRevenue = summary.canonical.byCategory.cancellation_fee;
    const cardSurchargeRevenue = summary.canonical.byCategory.card_surcharge;
    const roundingAdjustmentRevenue = summary.canonical.byCategory.adjustment_rounding;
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
    const currentBehavior = summarizeBookingBehavior(records, summary, start, end);
    const priorBehavior = comparisonEnabled && previousStart && previousEnd
        ? summarizeBookingBehavior(records, previous, previousStart, previousEnd)
        : summarizeBookingBehavior([], emptyEsrSummary(), start, start);
    const comparisonHasData = Boolean(comparisonEnabled &&
        (previous.expectedStayRevenue !== 0 ||
            priorOccupancy.soldBedNights > 0 ||
            priorBehavior.activeBookingIds.size > 0));
    const currentDaily = buildDailyRevenueMaps(summary);
    const previousDaily = buildDailyRevenueMaps(previous);
    const futureDaily = buildDailyRevenueMaps(futureSummary);
    // Historical daily trend (strictly completed days in [start, end))
    const dailyTrend = [];
    const dowAgg = Array.from({ length: 7 }, () => ({
        occupancySum: 0,
        revenueSum: 0,
        sampleDays: 0,
    }));
    for (let time = start.getTime(); time < end.getTime(); time += businessDateHelpers_1.BUSINESS_DAY_MS) {
        const date = new Date(time);
        const key = (0, businessDateHelpers_1.businessDateKey)(date);
        const dayOccObj = summarizeIndexedOccupancy(occupiedByDay, date, new Date(time + businessDateHelpers_1.BUSINESS_DAY_MS));
        const dayOcc = percent(dayOccObj.occupancyRate);
        const dayRev = money(currentDaily.revenue.get(key) ?? 0);
        const dayRoomRev = money(currentDaily.roomRevenue.get(key) ?? 0);
        const dayCollected = money(currentDaily.collected.get(key) ?? 0);
        const dayUnpaid = money(currentDaily.unpaid.get(key) ?? 0);
        const dayAdr = dayOccObj.soldBedNights > 0 ? money(dayRoomRev / dayOccObj.soldBedNights) : 0;
        const dayRevpab = dayOccObj.availableBedNights > 0 ? money(dayRoomRev / dayOccObj.availableBedNights) : 0;
        dailyTrend.push({
            date: key,
            revenue: dayRev,
            collectedRevenue: dayCollected,
            unpaidRevenue: dayUnpaid,
            occupancy: dayOcc,
            adr: dayAdr,
            revpab: dayRevpab,
        });
        const [y, m, d] = key.split("-").map(Number);
        const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
        const monIdx = (utcDay + 6) % 7;
        dowAgg[monIdx].occupancySum += dayOcc;
        dowAgg[monIdx].revenueSum += dayRev;
        dowAgg[monIdx].sampleDays += 1;
    }
    // Future on-the-books daily points (kept strictly separate from historical KPIs)
    const futureDailyPoints = [];
    if (hasFuturePortion && futureStart && futureEnd) {
        for (let time = futureStart.getTime(); time < futureEnd.getTime(); time += businessDateHelpers_1.BUSINESS_DAY_MS) {
            const date = new Date(time);
            const key = (0, businessDateHelpers_1.businessDateKey)(date);
            const dayOccObj = summarizeIndexedOccupancy(occupiedByDay, date, new Date(time + businessDateHelpers_1.BUSINESS_DAY_MS));
            const dayRev = money(futureDaily.revenue.get(key) ?? 0);
            const dayRoomRev = money(futureDaily.roomRevenue.get(key) ?? 0);
            futureDailyPoints.push({
                date: key,
                revenue: dayRev,
                collectedRevenue: money(futureDaily.collected.get(key) ?? 0),
                unpaidRevenue: money(futureDaily.unpaid.get(key) ?? 0),
                occupancy: percent(dayOccObj.occupancyRate),
                adr: dayOccObj.soldBedNights > 0 ? money(dayRoomRev / dayOccObj.soldBedNights) : 0,
                revpab: dayOccObj.availableBedNights > 0 ? money(dayRoomRev / dayOccObj.availableBedNights) : 0,
            });
        }
    }
    // Previous daily series aligned to historical period
    const previousDailyPoints = [];
    if (comparisonEnabled && previousStart && previousEnd) {
        for (let time = previousStart.getTime(); time < previousEnd.getTime(); time += businessDateHelpers_1.BUSINESS_DAY_MS) {
            const date = new Date(time);
            const key = (0, businessDateHelpers_1.businessDateKey)(date);
            const dayOccObj = summarizeIndexedOccupancy(occupiedByDay, date, new Date(time + businessDateHelpers_1.BUSINESS_DAY_MS));
            const dayRoomRev = money(previousDaily.roomRevenue.get(key) ?? 0);
            previousDailyPoints.push({
                date: key,
                revenue: money(previousDaily.revenue.get(key) ?? 0),
                occupancy: percent(dayOccObj.occupancyRate),
                adr: dayOccObj.soldBedNights > 0 ? money(dayRoomRev / dayOccObj.soldBedNights) : 0,
                revpab: dayOccObj.availableBedNights > 0 ? money(dayRoomRev / dayOccObj.availableBedNights) : 0,
            });
        }
    }
    // Monthly trend across historical completed months
    const monthsInSpan = [];
    if (hasCompletedDays) {
        let cursorMonth = startDate.slice(0, 7);
        const endMonthKey = endDate.slice(0, 7);
        while (cursorMonth <= endMonthKey) {
            monthsInSpan.push(cursorMonth);
            cursorMonth = (0, businessDateHelpers_1.shiftBusinessMonth)(cursorMonth, 1);
        }
    }
    const prevMonthsInSpan = [];
    if (comparisonEnabled && previousStartDate && previousEndDate) {
        let prevCursorMonth = previousStartDate.slice(0, 7);
        const prevEndMonthKey = previousEndDate.slice(0, 7);
        while (prevCursorMonth <= prevEndMonthKey) {
            prevMonthsInSpan.push(prevCursorMonth);
            prevCursorMonth = (0, businessDateHelpers_1.shiftBusinessMonth)(prevCursorMonth, 1);
        }
    }
    const monthlyTrend = monthsInSpan.map((mKey, index) => {
        const mBounds = (0, businessDateHelpers_1.businessMonthBounds)(mKey);
        const mStart = new Date(Math.max(mBounds.start.getTime(), start.getTime()));
        const mEnd = new Date(Math.min(mBounds.end.getTime(), end.getTime()));
        const mOcc = summarizeIndexedOccupancy(occupiedByDay, mStart, mEnd);
        const fullMonthDays = Math.round((mBounds.end.getTime() - mBounds.start.getTime()) / businessDateHelpers_1.BUSINESS_DAY_MS);
        const isPartial = mOcc.days < fullMonthDays;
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
        const prevKey = comparisonEnabled ? (prevMonthsInSpan[index] ?? null) : null;
        let prevRev = null;
        let prevOccPct = null;
        let prevAdrVal = null;
        let prevRevpabVal = null;
        let prevSliceStartDate = null;
        let prevSliceEndDate = null;
        if (prevKey && previousStart && previousEnd) {
            const pBounds = (0, businessDateHelpers_1.businessMonthBounds)(prevKey);
            const pStart = new Date(Math.max(pBounds.start.getTime(), previousStart.getTime()));
            const pEnd = new Date(Math.min(pBounds.end.getTime(), previousEnd.getTime()));
            if (pEnd > pStart) {
                let pSum = 0;
                let pRoomSum = 0;
                for (let t = pStart.getTime(); t < pEnd.getTime(); t += businessDateHelpers_1.BUSINESS_DAY_MS) {
                    const pk = (0, businessDateHelpers_1.businessDateKey)(new Date(t));
                    pSum += previousDaily.revenue.get(pk) ?? 0;
                    pRoomSum += previousDaily.roomRevenue.get(pk) ?? 0;
                }
                const pOcc = summarizeIndexedOccupancy(occupiedByDay, pStart, pEnd);
                prevRev = money(pSum);
                prevOccPct = percent(pOcc.occupancyRate);
                prevAdrVal = pOcc.soldBedNights > 0 ? money(pRoomSum / pOcc.soldBedNights) : 0;
                prevRevpabVal = pOcc.availableBedNights > 0 ? money(pRoomSum / pOcc.availableBedNights) : 0;
                prevSliceStartDate = (0, businessDateHelpers_1.businessDateKey)(pStart);
                prevSliceEndDate = (0, businessDateHelpers_1.businessDateKey)(new Date(pEnd.getTime() - businessDateHelpers_1.BUSINESS_DAY_MS));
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
            isPartial,
            previousMonth: prevKey,
            previousStartDate: prevSliceStartDate,
            previousEndDate: prevSliceEndDate,
            previousRevenue: prevRev,
            previousOccupancy: prevOccPct,
            previousAdr: prevAdrVal,
            previousRevpab: prevRevpabVal,
        };
    });
    // Granularity: <= 31 days -> day, 32..95 days (2-3 months) -> week, > 95 days -> month
    const granularity = requestedDays <= 31 ? "day" : requestedDays <= 95 ? "week" : "month";
    const trendPoints = (() => {
        if (granularity === "day") {
            const historicalPoints = dailyTrend.map((day, idx) => {
                const prev = comparisonEnabled ? previousDailyPoints[idx] : undefined;
                return {
                    key: day.date,
                    label: day.date,
                    startDate: day.date,
                    endDate: day.date,
                    revenue: day.revenue,
                    collectedRevenue: day.collectedRevenue,
                    unpaidRevenue: day.unpaidRevenue,
                    occupancy: day.occupancy,
                    adr: day.adr,
                    revpab: day.revpab,
                    previousRevenue: prev?.revenue ?? null,
                    previousOccupancy: prev?.occupancy ?? null,
                    previousAdr: prev?.adr ?? null,
                    previousRevpab: prev?.revpab ?? null,
                    previousStartDate: prev?.date ?? null,
                    previousEndDate: prev?.date ?? null,
                    isPartial: false,
                    isFuture: false,
                };
            });
            const futurePoints = futureDailyPoints.map((day) => ({
                key: day.date,
                label: day.date,
                startDate: day.date,
                endDate: day.date,
                revenue: day.revenue,
                collectedRevenue: day.collectedRevenue,
                unpaidRevenue: day.unpaidRevenue,
                occupancy: day.occupancy,
                adr: day.adr,
                revpab: day.revpab,
                previousRevenue: null,
                previousOccupancy: null,
                previousAdr: null,
                previousRevpab: null,
                previousStartDate: null,
                previousEndDate: null,
                isPartial: false,
                isFuture: true,
            }));
            return [...historicalPoints, ...futurePoints];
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
                    adr: m.adr,
                    revpab: m.revpab,
                    previousRevenue: m.previousRevenue,
                    previousOccupancy: m.previousOccupancy,
                    previousAdr: m.previousAdr,
                    previousRevpab: m.previousRevpab,
                    previousStartDate: m.previousStartDate,
                    previousEndDate: m.previousEndDate,
                    isPartial: m.isPartial,
                    isFuture: false,
                };
            });
        }
        // Weekly buckets (7-day chunks) over historical completed days
        const buckets = [];
        for (let i = 0; i < dailyTrend.length; i += 7) {
            const slice = dailyTrend.slice(i, i + 7);
            const prevSlice = comparisonEnabled ? previousDailyPoints.slice(i, i + 7) : [];
            const bStart = new Date(`${slice[0].date}T00:00:00+07:00`);
            const bEnd = new Date(new Date(`${slice[slice.length - 1].date}T00:00:00+07:00`).getTime() + businessDateHelpers_1.BUSINESS_DAY_MS);
            const bOcc = summarizeIndexedOccupancy(occupiedByDay, bStart, bEnd);
            const bRoomRev = slice.reduce((s, d) => s + (currentDaily.roomRevenue.get(d.date) ?? 0), 0);
            let prevRev = null;
            let prevOcc = null;
            let prevAdrVal = null;
            let prevRevpabVal = null;
            if (prevSlice.length > 0) {
                const pStart = new Date(`${prevSlice[0].date}T00:00:00+07:00`);
                const pEnd = new Date(new Date(`${prevSlice[prevSlice.length - 1].date}T00:00:00+07:00`).getTime() + businessDateHelpers_1.BUSINESS_DAY_MS);
                const pOccObj = summarizeIndexedOccupancy(occupiedByDay, pStart, pEnd);
                const pRoomRev = prevSlice.reduce((s, d) => s + (previousDaily.roomRevenue.get(d.date) ?? 0), 0);
                prevRev = money(prevSlice.reduce((s, d) => s + d.revenue, 0));
                prevOcc = percent(pOccObj.occupancyRate);
                prevAdrVal = pOccObj.soldBedNights > 0 ? money(pRoomRev / pOccObj.soldBedNights) : 0;
                prevRevpabVal = pOccObj.availableBedNights > 0 ? money(pRoomRev / pOccObj.availableBedNights) : 0;
            }
            buckets.push({
                key: slice[0].date,
                label: slice[0].date,
                startDate: slice[0].date,
                endDate: slice[slice.length - 1].date,
                revenue: money(slice.reduce((s, d) => s + d.revenue, 0)),
                collectedRevenue: money(slice.reduce((s, d) => s + d.collectedRevenue, 0)),
                unpaidRevenue: money(slice.reduce((s, d) => s + d.unpaidRevenue, 0)),
                occupancy: percent(bOcc.occupancyRate),
                adr: bOcc.soldBedNights > 0 ? money(bRoomRev / bOcc.soldBedNights) : 0,
                revpab: bOcc.availableBedNights > 0 ? money(bRoomRev / bOcc.availableBedNights) : 0,
                previousRevenue: prevRev,
                previousOccupancy: prevOcc,
                previousAdr: prevAdrVal,
                previousRevpab: prevRevpabVal,
                previousStartDate: prevSlice[0]?.date ?? null,
                previousEndDate: prevSlice[prevSlice.length - 1]?.date ?? null,
                isPartial: slice.length < 7,
                isFuture: false,
            });
        }
        return buckets;
    })();
    // Channels
    const currentChannels = channelSummary(summary.entries);
    const priorChannels = channelSummary(previous.entries);
    const channels = [...new Set([...Object.keys(channelNames), ...currentChannels.keys()])].map((id) => {
        const channel = currentChannels.get(id);
        const priorChannel = priorChannels.get(id);
        const bookings = channel?.ids.size ?? 0;
        const rev = money(channel?.revenue ?? 0);
        const prevRev = money(priorChannel?.revenue ?? 0);
        const nights = channel?.nights ?? 0;
        const statusCounts = currentBehavior.channelStatusCounts.get(id) ?? {
            total: 0,
            cancelled: 0,
            noShow: 0,
        };
        const cancellationRate = statusCounts.total > 0
            ? percent((statusCounts.cancelled + statusCounts.noShow) / statusCounts.total)
            : 0;
        return {
            id,
            name: channelNames[id] ?? id,
            bookings,
            previousBookings: comparisonEnabled ? (priorChannel?.ids.size ?? 0) : null,
            revenue: rev,
            previousRevenue: comparisonEnabled ? prevRev : 0,
            revenueChange: comparisonEnabled ? (0, exports.percentageChange)(rev, prevRev) : null,
            averageNights: bookings ? Number((nights / bookings).toFixed(1)) : 0,
            adr: nights > 0 ? money(rev / nights) : 0,
            change: comparisonEnabled ? (0, exports.percentageChange)(bookings, priorChannel?.ids.size ?? 0) : null,
            cancellations: statusCounts.cancelled,
            noShows: statusCounts.noShow,
            cancellationRate,
        };
    });
    // Inventory (Dorm vs Private) & Room Groups with clear bed-nights vs room-nights units
    const allocated = allocateInventoryRevenue(summary.entries);
    const priorAllocated = allocateInventoryRevenue(previous.entries);
    const inventoryPerformance = ["dorm", "private"].map((id) => {
        const rooms = inventory.filter((room) => privateIds.has(room.id) === (id === "private"));
        const roomSet = new Set(rooms.map((r) => r.id));
        const groupCap = rooms.reduce((s, r) => s + r.capacity, 0);
        const current = hasCompletedDays
            ? summarizeIndexedOccupancy(occupiedByDay, start, end, roomSet, groupCap, rooms.length)
            : {
                days: 0,
                soldBedNights: 0,
                availableBedNights: 0,
                soldRoomNights: 0,
                availableRoomNights: 0,
                occupancyRate: 0,
                roomOccupancyRate: 0,
            };
        const prior = comparisonEnabled && previousStart && previousEnd
            ? summarizeIndexedOccupancy(occupiedByDay, previousStart, previousEnd, roomSet, groupCap, rooms.length)
            : {
                days: 0,
                soldBedNights: 0,
                availableBedNights: 0,
                soldRoomNights: 0,
                availableRoomNights: 0,
                occupancyRate: 0,
                roomOccupancyRate: 0,
            };
        const isPrivate = id === "private";
        const soldUnits = isPrivate ? current.soldRoomNights : current.soldBedNights;
        const availableUnits = isPrivate ? current.availableRoomNights : current.availableBedNights;
        const priorAvailableUnits = isPrivate ? prior.availableRoomNights : prior.availableBedNights;
        const rate = availableUnits > 0 ? money(allocated[id] / availableUnits) : 0;
        const priorRate = priorAvailableUnits > 0 ? money(priorAllocated[id] / priorAvailableUnits) : 0;
        const invAdr = soldUnits > 0 ? money(allocated[id] / soldUnits) : 0;
        const trend = dailyTrend.map((day) => {
            const dayStart = new Date(`${day.date}T00:00:00+07:00`);
            const occ = summarizeIndexedOccupancy(occupiedByDay, dayStart, new Date(dayStart.getTime() + businessDateHelpers_1.BUSINESS_DAY_MS), roomSet, groupCap, rooms.length);
            return {
                date: day.date,
                value: percent(occ.occupancyRate),
            };
        });
        return {
            id,
            name: isPrivate ? "Private Room" : "Dormitory",
            occupancy: percent(current.occupancyRate),
            roomOccupancy: percent(current.roomOccupancyRate),
            previousOccupancy: comparisonEnabled ? percent(prior.occupancyRate) : null,
            revenue: allocated[id],
            previousRevenue: comparisonEnabled ? priorAllocated[id] : null,
            rateLabel: isPrivate ? "RevPAR" : "RevPAB",
            rate,
            previousRate: comparisonEnabled ? priorRate : null,
            adr: invAdr,
            soldBedNights: current.soldBedNights,
            availableBedNights: current.availableBedNights,
            soldUnits,
            availableUnits,
            unitLabel: isPrivate ? "room-nights" : "bed-nights",
            changes: comparisonEnabled
                ? [
                    Number((percent(current.occupancyRate) - percent(prior.occupancyRate)).toFixed(1)),
                    (0, exports.percentageChange)(allocated[id], priorAllocated[id]),
                    (0, exports.percentageChange)(rate, priorRate),
                ]
                : [null, null, null],
            trend,
        };
    });
    const roomGroups = ROOM_GROUPS.map((group) => {
        const current = hasCompletedDays
            ? summarizeIndexedOccupancy(occupiedByDay, start, end, group.roomIds, group.capacity, group.rooms.length)
            : {
                days: 0,
                soldBedNights: 0,
                availableBedNights: 0,
                soldRoomNights: 0,
                availableRoomNights: 0,
                occupancyRate: 0,
                roomOccupancyRate: 0,
            };
        const prior = comparisonEnabled && previousStart && previousEnd
            ? summarizeIndexedOccupancy(occupiedByDay, previousStart, previousEnd, group.roomIds, group.capacity, group.rooms.length)
            : {
                days: 0,
                soldBedNights: 0,
                availableBedNights: 0,
                soldRoomNights: 0,
                availableRoomNights: 0,
                occupancyRate: 0,
                roomOccupancyRate: 0,
            };
        const isPrivate = group.category === "private";
        const rev = allocated.byGroup.get(group.id) ?? 0;
        const soldUnits = isPrivate ? current.soldRoomNights : current.soldBedNights;
        const availableUnits = isPrivate ? current.availableRoomNights : current.availableBedNights;
        const rate = availableUnits > 0 ? money(rev / availableUnits) : 0;
        const groupAdr = soldUnits > 0 ? money(rev / soldUnits) : 0;
        return {
            id: group.id,
            name: group.name,
            category: group.category,
            capacity: group.capacity,
            roomCount: group.rooms.length,
            soldBedNights: current.soldBedNights,
            availableBedNights: current.availableBedNights,
            soldUnits,
            availableUnits,
            unitLabel: isPrivate ? "room-nights" : "bed-nights",
            occupancy: percent(current.occupancyRate),
            previousOccupancy: comparisonEnabled ? percent(prior.occupancyRate) : null,
            occupancyChange: comparisonEnabled
                ? Number((percent(current.occupancyRate) - percent(prior.occupancyRate)).toFixed(1))
                : null,
            revenue: rev,
            rateLabel: isPrivate ? "RevPAR" : "RevPAB",
            rate,
            adr: groupAdr,
        };
    });
    // Canonical revenue breakdown groups — exact satang partition matching FinancialBreakdown modal palette
    const catSatang = summary.canonical.byCategorySatang;
    const revenueGroups = [
        {
            label: "ค่าห้อง — การจองเดิม",
            amount: (0, canonicalRevenue_1.fromSatang)(catSatang.accommodation_original),
            color: "#51d1dc",
            groupKey: "roomCharge-original",
        },
        {
            label: "ค่าห้อง — Extension",
            amount: (0, canonicalRevenue_1.fromSatang)(catSatang.accommodation_extension),
            color: "#8adfe6",
            groupKey: "roomCharge-extension",
        },
        {
            label: "Slow Boat และทัวร์",
            amount: (0, canonicalRevenue_1.fromSatang)(catSatang.service_tour),
            color: "#2dd4bf",
            groupKey: null,
        },
        {
            label: "บริการเสริมและขายหน้าร้าน",
            amount: (0, canonicalRevenue_1.fromSatang)(catSatang.service_rental + catSatang.service_other + catSatang.standalone_sale),
            color: "#60a5fa",
            groupKey: null,
        },
        {
            label: "ค่าธรรมเนียม No-Show และยกเลิก",
            amount: (0, canonicalRevenue_1.fromSatang)(catSatang.no_show_fee + catSatang.cancellation_fee),
            color: "#f59e0b",
            groupKey: null,
        },
        {
            label: "ค่าธรรมเนียมบัตร 3%",
            amount: (0, canonicalRevenue_1.fromSatang)(catSatang.card_surcharge),
            color: "#94a3b8",
            groupKey: null,
        },
        {
            label: "ปรับยอด / คืนเงิน / ปัดเศษ",
            amount: (0, canonicalRevenue_1.fromSatang)(catSatang.adjustment_discount_refund +
                catSatang.adjustment_rounding +
                catSatang.adjustment_other),
            color: "#a78bfa",
            groupKey: null,
        },
    ];
    // Payment methods (legacy all-5 + clean paid-only vs unpaid status separation)
    const currentPayments = summarizePaymentMethods(summary);
    const priorPayments = summarizePaymentMethods(previous);
    const totalAllPayments = ALL_PAYMENT_METHODS.reduce((s, m) => s + Math.max(0, currentPayments[m]), 0);
    const paymentMethods = ALL_PAYMENT_METHODS.map((method) => {
        const amount = money(currentPayments[method]);
        const previousAmount = money(priorPayments[method]);
        return {
            method,
            amount,
            share: totalAllPayments > 0 ? percent(Math.max(0, amount) / totalAllPayments) : 0,
            previousAmount: comparisonEnabled ? previousAmount : 0,
            change: comparisonEnabled ? (0, exports.percentageChange)(amount, previousAmount) : null,
        };
    });
    const totalPaidAmount = PAID_ONLY_METHODS.reduce((s, m) => s + Math.max(0, currentPayments[m]), 0);
    const paidPaymentMethods = PAID_ONLY_METHODS.map((method) => {
        const amount = money(currentPayments[method]);
        const previousAmount = money(priorPayments[method]);
        return {
            method,
            amount,
            share: totalPaidAmount > 0 ? percent(Math.max(0, amount) / totalPaidAmount) : 0,
            previousAmount: comparisonEnabled ? previousAmount : null,
            change: comparisonEnabled ? (0, exports.percentageChange)(amount, previousAmount) : null,
        };
    });
    const unpaidSummary = {
        amount: money(currentPayments.Unpaid),
        shareOfStayRevenue: summary.expectedStayRevenue > 0
            ? percent(Math.max(0, currentPayments.Unpaid) / summary.expectedStayRevenue)
            : 0,
        previousAmount: comparisonEnabled ? money(priorPayments.Unpaid) : null,
        change: comparisonEnabled
            ? (0, exports.percentageChange)(money(currentPayments.Unpaid), money(priorPayments.Unpaid))
            : null,
    };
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
            previousRevenue: comparisonEnabled ? prevRev : 0,
            change: comparisonEnabled ? (0, exports.percentageChange)(rev, prevRev) : null,
        };
    })
        .sort((a, b) => b.revenue - a.revenue);
    // Day-of-week patterns (historical completed days only)
    const dayOfWeek = DAY_OF_WEEK_LABELS.map((label, idx) => ({
        dayIndex: idx,
        label,
        avgOccupancy: dowAgg[idx].sampleDays > 0
            ? Number((dowAgg[idx].occupancySum / dowAgg[idx].sampleDays).toFixed(2))
            : 0,
        avgRevenue: dowAgg[idx].sampleDays > 0 ? money(dowAgg[idx].revenueSum / dowAgg[idx].sampleDays) : 0,
        sampleDays: dowAgg[idx].sampleDays,
    }));
    // On-the-books summary for future portion of requested range (when range includes today/future)
    const onTheBooks = hasFuturePortion && futureStart && futureEnd && futureStartDate && futureEndDate
        ? (() => {
            const futOcc = summarizeIndexedOccupancy(occupiedByDay, futureStart, futureEnd);
            const futBookingIds = new Set(futureSummary.entries.map((e) => e.booking.bookingId));
            return {
                startDate: futureStartDate,
                endDate: futureEndDate,
                days: futureDays,
                stayRevenue: futureSummary.expectedStayRevenue,
                occupancy: percent(futOcc.occupancyRate),
                reservedBedNights: futOcc.soldBedNights,
                availableBedNights: futOcc.availableBedNights,
                remainingAvailableBedNights: Math.max(0, futOcc.availableBedNights - futOcc.soldBedNights),
                bookingsCount: futBookingIds.size,
            };
        })()
        : null;
    // DECOUPLED LIVE FORWARD OUTLOOK — ALWAYS anchored to today in Asia/Bangkok (3 non-overlapping calendar months)
    const todayStart = new Date(`${today}T00:00:00+07:00`);
    const upcomingMonths = [0, 1, 2].map((offset) => {
        const mKey = (0, businessDateHelpers_1.shiftBusinessMonth)(liveCurrentMonth, offset);
        const bounds = (0, businessDateHelpers_1.businessMonthBounds)(mKey);
        const range = (0, businessDateHelpers_1.businessMonthDateRange)(mKey);
        const isCurrentMonth = offset === 0;
        const fullOcc = summarizeIndexedOccupancy(occupiedByDay, bounds.start, bounds.end);
        const remainingStart = isCurrentMonth && todayStart > bounds.start ? todayStart : bounds.start;
        const remOcc = summarizeIndexedOccupancy(occupiedByDay, remainingStart, bounds.end);
        const totalDays = (bounds.end.getTime() - bounds.start.getTime()) / businessDateHelpers_1.BUSINESS_DAY_MS;
        const bars = Array.from({ length: 7 }, (_, index) => {
            const from = new Date(bounds.start.getTime() + Math.floor((index * totalDays) / 7) * businessDateHelpers_1.BUSINESS_DAY_MS);
            const to = new Date(bounds.start.getTime() + Math.floor(((index + 1) * totalDays) / 7) * businessDateHelpers_1.BUSINESS_DAY_MS);
            return percent(summarizeIndexedOccupancy(occupiedByDay, from, to).occupancyRate);
        });
        return {
            month: mKey,
            isCurrentMonth,
            startDate: range.startDate,
            endDate: range.endDate,
            remainingStartDate: (0, businessDateHelpers_1.businessDateKey)(remainingStart),
            bookedOccupancy: percent(fullOcc.occupancyRate),
            remainingOccupancy: percent(remOcc.occupancyRate),
            reservedBedNights: remOcc.soldBedNights,
            availableBedNights: remOcc.availableBedNights,
            remainingAvailableBedNights: Math.max(0, remOcc.availableBedNights - remOcc.soldBedNights),
            fullMonthReservedBedNights: fullOcc.soldBedNights,
            fullMonthAvailableBedNights: fullOcc.availableBedNights,
            calendarDate: isCurrentMonth ? today : range.startDate,
            bars,
        };
    });
    // Legacy outlook kept for backwards compatibility with existing unit/integration tests
    const outlook = [
        { title: "Next Month", start: nextMonthBounds.start, end: nextMonthBounds.end },
        ...[30, 60, 90].map((windowDays) => ({
            title: `${windowDays} Days`,
            start: requestedEnd,
            end: new Date(requestedEnd.getTime() + windowDays * businessDateHelpers_1.BUSINESS_DAY_MS),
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
    const totalNights = Array.from(currentChannels.values()).reduce((s, c) => s + c.nights, 0);
    return {
        month,
        previousMonth,
        nextMonth,
        period: {
            startDate,
            endDate,
            days,
            requestedStartDate,
            requestedEndDate,
            requestedDays,
            today,
            latestCompletedDay,
            hasCompletedDays,
            isCappedAtCompletedDay,
            hasFuturePortion,
            futureStartDate,
            futureEndDate,
            preset,
            compare,
            previousStartDate,
            previousEndDate,
            previousDays,
        },
        comparison: {
            mode: compare,
            enabled: Boolean(comparisonEnabled),
            startDate: previousStartDate,
            endDate: previousEndDate,
            days: previousDays,
            hasData: comparisonHasData,
        },
        generatedAt: now.toISOString(),
        capacity,
        revenueBasis: "canonical-revenue",
        canonicalRevenue: {
            totalRevenue: summary.canonical.totalRevenue,
            accommodationRevenue: summary.canonical.accommodationRevenue,
            byGroup: summary.canonical.byGroup,
            byCategory: summary.canonical.byCategory,
        },
        stats: {
            stayRevenue: summary.expectedStayRevenue,
            totalRevenue: summary.canonical.totalRevenue,
            collectedRevenue,
            collectionRate,
            outstandingBalance: summary.unpaidRevenue,
            roomRevenue,
            serviceRevenue,
            otherRevenue,
            adjustmentsRevenue,
            noShowFeeRevenue,
            cancellationFeeRevenue,
            cardSurchargeRevenue,
            roundingAdjustmentRevenue,
            occupancy: percent(occupancy.occupancyRate),
            revpab,
            adr,
            bookingsCount: currentBehavior.activeBookingIds.size,
            totalNights: Number(totalNights.toFixed(1)),
            forwardOccupancy: outlook[0].occupancy,
            previous: comparisonEnabled
                ? {
                    stayRevenue: previous.expectedStayRevenue,
                    collectedRevenue: priorCollectedRevenue,
                    outstandingBalance: previous.unpaidRevenue,
                    occupancy: percent(priorOccupancy.occupancyRate),
                    revpab: priorRevpab,
                    adr: priorAdr,
                    bookingsCount: priorBehavior.activeBookingIds.size,
                    cancellationRate: priorBehavior.bookingBehavior.cancellationRate,
                    noShowRate: priorBehavior.bookingBehavior.noShowRate,
                    extensionRate: priorBehavior.bookingBehavior.extensionRate,
                }
                : null,
            changes: {
                stayRevenue: comparisonEnabled
                    ? (0, exports.percentageChange)(summary.expectedStayRevenue, previous.expectedStayRevenue)
                    : null,
                collectedRevenue: comparisonEnabled
                    ? (0, exports.percentageChange)(collectedRevenue, priorCollectedRevenue)
                    : null,
                outstandingBalance: comparisonEnabled
                    ? (0, exports.percentageChange)(summary.unpaidRevenue, previous.unpaidRevenue)
                    : null,
                occupancy: comparisonEnabled
                    ? Number((percent(occupancy.occupancyRate) - percent(priorOccupancy.occupancyRate)).toFixed(1))
                    : null,
                revpab: comparisonEnabled ? (0, exports.percentageChange)(revpab, priorRevpab) : null,
                adr: comparisonEnabled ? (0, exports.percentageChange)(adr, priorAdr) : null,
                bookingsCount: comparisonEnabled
                    ? (0, exports.percentageChange)(currentBehavior.activeBookingIds.size, priorBehavior.activeBookingIds.size)
                    : null,
            },
        },
        monthOutlook,
        onTheBooks,
        dailyTrend,
        trendSeries: {
            granularity,
            todayBoundaryKey: hasFuturePortion ? today : null,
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
        paidPaymentMethods,
        unpaidSummary,
        serviceBreakdown,
        bookingBehavior: currentBehavior.bookingBehavior,
        guestOrigins: currentBehavior.guestOrigins,
        totalRevenue: summary.expectedStayRevenue,
        upcomingMonths,
        outlook,
    };
};
exports.buildRangeAnalytics = buildRangeAnalytics;
/** Backwards-compatible single-month entry point used by existing tests and callers. */
const buildAnalytics = (records, blocks, month, now = new Date()) => {
    const range = (0, businessDateHelpers_1.businessMonthDateRange)(month);
    if (!range)
        throw new Error("Invalid analytics month");
    return (0, exports.buildRangeAnalytics)(records, blocks, {
        startDate: range.startDate,
        endDate: range.endDate,
        compare: "previous",
        preset: "month",
        enforceHistoricalCutoff: false,
    }, now);
};
exports.buildAnalytics = buildAnalytics;
//# sourceMappingURL=analytics.js.map