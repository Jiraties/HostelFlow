"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildOperationalCheckInExportRows = exports.buildBookingExportRows = exports.classifyExportRooms = void 0;
const roomInventory_1 = require("../config/roomInventory");
const businessDateHelpers_1 = require("./businessDateHelpers");
const commercialSegmentHelpers_1 = require("./commercialSegmentHelpers");
const transactionCorrections_1 = require("../services/transactionCorrections");
const bookingsReportHelpers_1 = require("./bookingsReportHelpers");
const expectedStayRevenueHelpers_1 = require("./expectedStayRevenueHelpers");
const canonicalRevenue_1 = require("./canonicalRevenue");
const exportFilters_1 = require("./exportFilters");
const serviceTypes = new Set(expectedStayRevenueHelpers_1.EXPECTED_STAY_REVENUE_SERVICE_TYPES);
const inventory = new Map(roomInventory_1.ROOM_INVENTORY.map((room) => [room.id, room]));
/** A commercial charge is indivisible: mixed room types never duplicate it. */
const classifyExportRooms = (rooms) => {
    if (rooms.length === 0 || rooms.some((id) => !inventory.has(id)))
        return "unclassified";
    const categories = new Set(rooms.map((id) => inventory.get(id).category));
    return categories.size > 1 ? "mixed" : [...categories][0];
};
exports.classifyExportRooms = classifyExportRooms;
const matchesRoomCategory = (category, filters) => category === "mixed" || category === "unclassified"
    ? filters.categories.includes("private") || filters.categories.includes("dorm")
    : filters.categories.includes(category);
const roomsForSegment = (booking, segment) => [
    ...new Set((0, commercialSegmentHelpers_1.commercialRoomSlices)(booking)
        .filter((slice) => !segment ||
        (new Date(slice.from) < new Date(segment.to) &&
            new Date(slice.to) > new Date(segment.from)))
        .flatMap((slice) => slice.roomIds)),
];
const serviceRelated = (transaction, transactions, visited = new Set()) => {
    if (serviceTypes.has(transaction.type) ||
        (transaction.relatedTransactionType && serviceTypes.has(transaction.relatedTransactionType))) {
        return true;
    }
    if (!transaction.relatedTransactionId || visited.has(transaction.relatedTransactionId)) {
        return false;
    }
    visited.add(transaction.relatedTransactionId);
    const parent = transactions.find((candidate) => String(candidate._id) === transaction.relatedTransactionId);
    return parent ? serviceRelated(parent, transactions, visited) : false;
};
/** Refunds can reference a room charge directly or the receipt settling it. */
const segmentForTransaction = (transaction, transactions, segments) => {
    const visited = new Set();
    let current = transaction;
    while (!visited.has(current)) {
        visited.add(current);
        const { _id, commercialSegmentId, relatedTransactionId } = current;
        const segment = segments.find((candidate) => (commercialSegmentId && String(candidate._id) === commercialSegmentId) ||
            candidate.transactionId === String(_id) ||
            candidate.transactionId === relatedTransactionId);
        if (segment)
            return segment;
        if (!relatedTransactionId)
            return undefined;
        const parent = transactions.find((candidate) => String(candidate._id) === relatedTransactionId);
        if (!parent)
            return undefined;
        current = parent;
    }
    return undefined;
};
const rowCategoryForEntry = (entry) => {
    if (entry.group === "accommodation" || (entry.group === "adjustments" && entry.segment)) {
        return entry.roomCategory || "unclassified";
    }
    if (entry.group === "services")
        return "services";
    return "other";
};
const rowKindForEntry = (entry) => {
    if (entry.group === "accommodation")
        return "accommodation";
    if (entry.group === "services")
        return "service";
    if (entry.group === "other")
        return "other";
    return "adjustment";
};
const matchesCategoryFilter = (category, filters) => {
    if (category === "services")
        return filters.categories.includes("services");
    if (category === "other")
        return filters.categories.includes("other");
    return matchesRoomCategory(category, filters);
};
const resolvePaymentForEntry = (entry, filters, allPaymentMethodsSelected) => {
    const activeMethodEntries = Object.entries(entry.paymentAmountsSatang).filter(([, satang]) => satang !== 0);
    if (allPaymentMethodsSelected) {
        return {
            matched: true,
            amount: entry.amount,
            paymentMethod: activeMethodEntries.length > 0
                ? activeMethodEntries.map(([method]) => method).join(" + ")
                : entry.paymentMethod,
        };
    }
    // Segment-linked adjustments/reductions carry zero in paymentAmountsSatang (their effect is
    // already reflected in the parent segment's normalized paymentAmounts), so match on their own method.
    if (entry.group === "adjustments" && entry.segment) {
        return filters.paymentMethods.includes(entry.paymentMethod)
            ? { matched: true, amount: entry.amount, paymentMethod: entry.paymentMethod }
            : { matched: false, amount: 0, paymentMethod: "" };
    }
    if (activeMethodEntries.length === 0) {
        return filters.paymentMethods.includes(entry.paymentMethod)
            ? { matched: true, amount: entry.amount, paymentMethod: entry.paymentMethod }
            : { matched: false, amount: 0, paymentMethod: "" };
    }
    const matchedEntries = activeMethodEntries.filter(([method]) => filters.paymentMethods.includes(method));
    if (matchedEntries.length === 0) {
        return { matched: false, amount: 0, paymentMethod: "" };
    }
    // If all active methods for this entry matched, emit the entry's full signed amount so
    // room + roomRefund pairs preserve exact component rows.
    if (matchedEntries.length === activeMethodEntries.length) {
        return {
            matched: true,
            amount: entry.amount,
            paymentMethod: matchedEntries.map(([method]) => method).join(" + "),
        };
    }
    // Split payment filtered to a subset of its methods: emit only the matched methods' satang.
    const matchedSatang = matchedEntries.reduce((sum, [, satang]) => sum + satang, 0);
    return {
        matched: true,
        amount: (0, canonicalRevenue_1.fromSatang)(matchedSatang),
        paymentMethod: matchedEntries.map(([method]) => method).join(" + "),
    };
};
/**
 * Canonical Revenue Export row builder.
 * Uses the single canonical integer-satang revenue engine so unfiltered exports reconcile to the
 * exact satang (0.00 THB variance) with Analytics, Financial Breakdown, and Home.
 */
const buildBookingExportRows = (records, bounds, filters) => {
    if ((0, exportFilters_1.hasEmptyExportDimension)(filters))
        return [];
    const allowedMethods = (0, exportFilters_1.exportFilterValues)().paymentMethods;
    const allPaymentMethodsSelected = filters.paymentMethods.length === allowedMethods.length;
    const summary = (0, canonicalRevenue_1.summarizeCanonicalRevenue)(records, bounds.start, bounds.end);
    const rows = [];
    for (const entry of summary.entries) {
        if (entry.sourceType === "booking") {
            if (!(0, exportFilters_1.matchesExportStatus)(entry.booking, filters))
                continue;
        }
        else {
            // Standalone sales are completed walk-in sales; include whenever any active/checkedOut status is selected.
            const includesActiveSaleStatus = filters.bookingStatuses.includes("checkedOut") ||
                filters.bookingStatuses.some((status) => status !== "voided" && status !== "cancelled" && status !== "noShow");
            if (!includesActiveSaleStatus)
                continue;
        }
        if (!filters.bookingChannels.includes(entry.platformId))
            continue;
        const category = rowCategoryForEntry(entry);
        if (!matchesCategoryFilter(category, filters))
            continue;
        const payment = resolvePaymentForEntry(entry, filters, allPaymentMethodsSelected);
        if (!payment.matched)
            continue;
        const deposits = entry.sourceType === "booking" && entry.category === "accommodation_original"
            ? (entry.booking.transactions || []).filter((tx) => (0, bookingsReportHelpers_1.isBookingsReportCollectedDeposit)(tx) &&
                filters.paymentMethods.includes(tx.paymentMethod) &&
                filters.bookingChannels.includes((0, commercialSegmentHelpers_1.transactionPlatformId)(entry.booking, tx)))
            : [];
        const txIds = [];
        if (entry.transactionId)
            txIds.push(entry.transactionId);
        for (const dep of deposits) {
            if (dep._id)
                txIds.push(String(dep._id));
        }
        const from = entry.stayFrom ??
            (entry.sourceType === "standaloneSale"
                ? entry.revenueDate
                : entry.booking.checkIn
                    ? new Date(entry.booking.checkIn)
                    : entry.revenueDate);
        const to = entry.stayTo ??
            (entry.sourceType === "standaloneSale"
                ? entry.revenueDate
                : entry.booking.checkOut
                    ? new Date(entry.booking.checkOut)
                    : entry.revenueDate);
        rows.push({
            booking: entry.booking,
            sourceType: entry.sourceType,
            category,
            canonicalGroup: entry.group,
            canonicalCategory: entry.category,
            kind: rowKindForEntry(entry),
            sourceId: entry.transactionId || entry.segmentId || entry.id,
            transactionIds: txIds,
            channelBookingId: entry.channelBookingId || entry.bookingId || entry.saleId || "",
            revenueDate: entry.revenueDate,
            revenueDateKey: entry.revenueDateKey,
            from,
            to,
            rooms: entry.rooms,
            platformId: entry.platformId,
            paymentMethod: payment.paymentMethod,
            amount: payment.amount,
            depositCollected: entry.sourceType === "booking" && entry.category === "accommodation_original"
                ? (0, bookingsReportHelpers_1.bookingsReportDepositCollectedTotal)(deposits)
                : "",
            createdBy: entry.createdBy || entry.booking.staffUsername,
            note: entry.note || "",
            transactionType: entry.group === "accommodation" ? undefined : entry.transactionType,
        });
    }
    // If voided records were explicitly requested (audit inspection only), append them with 0 revenue impact note
    if (filters.bookingStatuses.includes("voided")) {
        for (const record of records) {
            if (!record.voided)
                continue;
            const checkIn = record.checkIn ? new Date(record.checkIn) : null;
            if (!checkIn || checkIn < bounds.start || checkIn >= bounds.end)
                continue;
            const transactions = (0, transactionCorrections_1.effectiveBookingTransactions)(record);
            const source = typeof record.toObject === "function" ? record.toObject() : record;
            const financialBooking = {
                ...source,
                transactions,
                roomStays: (source.roomStays || []).map((stay) => ({
                    ...stay,
                    roomIds: stay.roomIds?.length ? stay.roomIds : stay.roomId ? [stay.roomId] : [],
                })),
            };
            const segments = (0, commercialSegmentHelpers_1.effectiveCommercialSegments)(financialBooking);
            for (const segment of segments) {
                const tx = transactions.find((c) => String(c._id) === segment.transactionId);
                const rooms = roomsForSegment(financialBooking, segment);
                const category = (0, exports.classifyExportRooms)(rooms);
                if (!matchesRoomCategory(category, filters) ||
                    !filters.bookingChannels.includes(segment.platformId) ||
                    !(tx?.paymentMethod
                        ? filters.paymentMethods.includes(tx.paymentMethod)
                        : allPaymentMethodsSelected)) {
                    continue;
                }
                const segStart = new Date(segment.from);
                rows.push({
                    booking: record,
                    sourceType: "booking",
                    category,
                    kind: "accommodation",
                    sourceId: String(segment._id || segment.transactionId),
                    transactionIds: tx?._id ? [String(tx._id)] : [],
                    channelBookingId: segment.channelBookingId || record.bookingId,
                    revenueDate: segStart,
                    revenueDateKey: (0, businessDateHelpers_1.businessDateKey)(segStart),
                    from: segStart,
                    to: new Date(segment.to),
                    rooms,
                    platformId: segment.platformId,
                    paymentMethod: tx?.paymentMethod || "",
                    amount: tx?.amount ?? segment.amount,
                    depositCollected: "",
                    createdBy: segment.createdBy || record.staffUsername,
                    note: [segment.note || record.note || "", "Void (ข้อมูลตรวจสอบ ไม่นับเป็นรายได้)"]
                        .filter(Boolean)
                        .join(" · "),
                });
            }
        }
    }
    rows.sort((a, b) => {
        if (a.revenueDateKey !== b.revenueDateKey) {
            return a.revenueDateKey.localeCompare(b.revenueDateKey);
        }
        return (a.booking.name || "").localeCompare(b.booking.name || "");
    });
    return rows;
};
exports.buildBookingExportRows = buildBookingExportRows;
/**
 * Optional operational check-in roster row builder (explicitly requested via reportMode=checkIn).
 */
const buildOperationalCheckInExportRows = (bookings, bounds, filters) => {
    if ((0, exportFilters_1.hasEmptyExportDimension)(filters))
        return [];
    const matchesPayment = (method) => method
        ? filters.paymentMethods.includes(method)
        : filters.paymentMethods.length === (0, exportFilters_1.exportFilterValues)().paymentMethods.length;
    const rows = [];
    bookings.forEach((booking) => {
        if (!(0, exportFilters_1.matchesExportStatus)(booking, filters))
            return;
        const transactions = (0, transactionCorrections_1.effectiveBookingTransactions)(booking);
        const { adjustments: cancellationAdjustments, needsReview: cancellationNeedsReview, } = (0, bookingsReportHelpers_1.bookingsReportUnpaidCancellationAdjustments)(booking, transactions);
        const source = typeof booking.toObject === "function" ? booking.toObject() : booking;
        const financialBooking = {
            ...source,
            transactions,
            roomStays: (source.roomStays || []).map((stay) => ({
                ...stay,
                roomIds: stay.roomIds?.length ? stay.roomIds : stay.roomId ? [stay.roomId] : [],
            })),
        };
        const segments = (0, commercialSegmentHelpers_1.effectiveCommercialSegments)(financialBooking);
        segments
            .filter((segment) => new Date(segment.from) < bounds.end && new Date(segment.to) > bounds.start)
            .forEach((segment) => {
            const transaction = transactions.find((candidate) => String(candidate._id) === segment.transactionId);
            const rooms = roomsForSegment(financialBooking, segment);
            const category = (0, exports.classifyExportRooms)(rooms);
            if (!matchesRoomCategory(category, filters) ||
                !filters.bookingChannels.includes(segment.platformId) ||
                !matchesPayment(transaction?.paymentMethod)) {
                return;
            }
            const deposits = segment.kind === "original"
                ? transactions.filter((entry) => (0, bookingsReportHelpers_1.isBookingsReportCollectedDeposit)(entry) &&
                    filters.paymentMethods.includes(entry.paymentMethod) &&
                    filters.bookingChannels.includes((0, commercialSegmentHelpers_1.transactionPlatformId)(financialBooking, entry)))
                : [];
            const segFrom = new Date(segment.from);
            rows.push({
                booking,
                sourceType: "booking",
                category,
                kind: "accommodation",
                sourceId: String(segment._id || segment.transactionId),
                transactionIds: [transaction, ...deposits].flatMap((entry) => entry?._id ? [String(entry._id)] : []),
                channelBookingId: segment.channelBookingId || booking.bookingId,
                revenueDate: segFrom,
                revenueDateKey: (0, businessDateHelpers_1.businessDateKey)(segFrom),
                from: segFrom,
                to: new Date(segment.to),
                rooms,
                platformId: segment.platformId,
                paymentMethod: transaction?.paymentMethod || "",
                amount: transaction?.amount ?? segment.amount,
                depositCollected: segment.kind === "original" ? (0, bookingsReportHelpers_1.bookingsReportDepositCollectedTotal)(deposits) : "",
                createdBy: segment.createdBy || booking.staffUsername,
                note: [
                    segment.note || booking.note || "",
                    cancellationNeedsReview
                        ? "ตรวจสอบยอดยกเลิก: รายการชำระหรือปิดยอดไม่ระบุค่าห้องที่เกี่ยวข้อง"
                        : "",
                ]
                    .filter(Boolean)
                    .join(" · "),
            });
            const adjustment = cancellationAdjustments.get(segment.transactionId);
            if (adjustment !== undefined) {
                rows.push({
                    booking,
                    sourceType: "booking",
                    category,
                    kind: "adjustment",
                    sourceId: `cancel-unpaid:${segment.transactionId}`,
                    transactionIds: [],
                    channelBookingId: segment.channelBookingId || booking.bookingId,
                    revenueDate: segFrom,
                    revenueDateKey: (0, businessDateHelpers_1.businessDateKey)(segFrom),
                    from: segFrom,
                    to: new Date(segment.to),
                    rooms,
                    platformId: segment.platformId,
                    paymentMethod: "Unpaid",
                    amount: adjustment,
                    depositCollected: "",
                    createdBy: booking.cancellation?.cancelledByStaffUsername || booking.staffUsername,
                    note: "ยอดค้างรับที่ยกเลิก (คำนวณสำหรับรายงาน ไม่ใช่การคืนเงินจริง)",
                    transactionType: "cancelledUnpaidBalance",
                });
            }
        });
        transactions.forEach((transaction) => {
            const amount = (0, bookingsReportHelpers_1.bookingsReportTransactionAmount)(transaction);
            if (transaction.type === "roomCharge" || amount === 0)
                return;
            const isService = serviceRelated(transaction, transactions);
            const segment = segmentForTransaction(transaction, transactions, segments);
            const rooms = isService ? [] : roomsForSegment(financialBooking, segment);
            const category = isService ? "services" : (0, exports.classifyExportRooms)(rooms);
            const platformId = segment && !transaction.platformId
                ? segment.platformId
                : (0, commercialSegmentHelpers_1.transactionPlatformId)(financialBooking, transaction);
            if (!filters.bookingChannels.includes(platformId) ||
                !matchesPayment(transaction.paymentMethod)) {
                return;
            }
            if (category === "services"
                ? !filters.categories.includes("services")
                : !matchesRoomCategory(category, filters)) {
                return;
            }
            const revDate = transaction.createdAt ? new Date(transaction.createdAt) : new Date(booking.checkIn);
            rows.push({
                booking,
                sourceType: "booking",
                category,
                kind: serviceTypes.has(transaction.type) ? "service" : "adjustment",
                sourceId: String(transaction._id || ""),
                transactionIds: transaction._id ? [String(transaction._id)] : [],
                channelBookingId: booking.bookingId,
                revenueDate: revDate,
                revenueDateKey: (0, businessDateHelpers_1.businessDateKey)(revDate),
                from: new Date(booking.checkIn),
                to: new Date(booking.checkOut),
                rooms,
                platformId,
                paymentMethod: transaction.paymentMethod,
                amount,
                depositCollected: "",
                createdBy: transaction.createdBy || booking.staffUsername,
                note: transaction.note || "",
                transactionType: transaction.type,
            });
        });
    });
    return rows;
};
exports.buildOperationalCheckInExportRows = buildOperationalCheckInExportRows;
//# sourceMappingURL=bookingExportRows.js.map