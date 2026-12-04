"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.summarizeCanonicalRevenue = exports.buildCanonicalRevenueEntries = exports.canonicalRevenueStandaloneSaleQuery = exports.canonicalRevenueBookingQuery = exports.normalizePaidAmountsSatang = exports.CANONICAL_SERVICE_TYPES = exports.fromSatang = exports.toSatang = void 0;
const roomInventory_1 = require("../config/roomInventory");
const businessDateHelpers_1 = require("./businessDateHelpers");
const commercialSegmentHelpers_1 = require("./commercialSegmentHelpers");
const financeHelpers_1 = require("./financeHelpers");
const transactionCorrections_1 = require("../services/transactionCorrections");
const toSatang = (baht) => Math.round((Number(baht) || 0) * 100);
exports.toSatang = toSatang;
const fromSatang = (satang) => Number((satang / 100).toFixed(2));
exports.fromSatang = fromSatang;
exports.CANONICAL_SERVICE_TYPES = [
    "towel",
    "motorbike",
    "slowBoat",
    "joinTour",
    "extraBed",
    "pickACraft",
    "trek2D",
    "setMenu",
    "sleeperBus",
    "onlyWalk",
    "laundry",
    "bicycle",
    "car",
    "misc",
    "rainCoat",
    "passwordLock",
    "cooking",
];
const SERVICE_TYPE_SET = new Set(exports.CANONICAL_SERVICE_TYPES);
const TOUR_TYPES = new Set([
    "slowBoat",
    "joinTour",
    "trek2D",
    "onlyWalk",
    "sleeperBus",
]);
const RENTAL_TYPES = new Set(["motorbike", "bicycle", "car"]);
const REDUCTION_TYPES = new Set([
    "roomRefund",
    "roomChargeWriteOff",
    "cancellationRefund",
    "compensation",
]);
const REFUND_ONLY_TYPES = new Set([
    "roomRefund",
    "cancellationRefund",
    "compensation",
]);
const PAYMENT_EVENT_TYPES = new Set([
    "settlementCharge",
    "paymentCorrection",
]);
const PAID_METHODS = [
    "OTA",
    "Cash",
    "Card",
    "Transfer",
];
const ALL_METHODS = ["OTA", "Cash", "Card", "Transfer", "Unpaid"];
const ROOM_INVENTORY_MAP = new Map(roomInventory_1.ROOM_INVENTORY.map((room) => [room.id, room]));
const emptySatangPayments = () => ({
    OTA: 0,
    Cash: 0,
    Card: 0,
    Transfer: 0,
    Unpaid: 0,
});
const satangPaymentsToBaht = (amounts) => ({
    OTA: (0, exports.fromSatang)(amounts.OTA),
    Cash: (0, exports.fromSatang)(amounts.Cash),
    Card: (0, exports.fromSatang)(amounts.Card),
    Transfer: (0, exports.fromSatang)(amounts.Transfer),
    Unpaid: (0, exports.fromSatang)(amounts.Unpaid),
});
const emptyCategorySatang = () => ({
    accommodation_original: 0,
    accommodation_extension: 0,
    service_tour: 0,
    service_rental: 0,
    service_other: 0,
    standalone_sale: 0,
    no_show_fee: 0,
    cancellation_fee: 0,
    card_surcharge: 0,
    adjustment_discount_refund: 0,
    adjustment_rounding: 0,
    adjustment_other: 0,
});
const plainBooking = (record) => typeof record.toObject === "function"
    ? record.toObject()
    : record;
const plainTransaction = (transaction) => typeof transaction.toObject ===
    "function"
    ? transaction.toObject()
    : { ...transaction };
const txId = (transaction) => String(transaction._id || "");
const segId = (segment) => String(segment._id || "");
const isStandaloneRecord = (record) => Boolean(record.saleId);
const classifyRooms = (rooms) => {
    if (rooms.length === 0 || rooms.some((id) => !ROOM_INVENTORY_MAP.has(id))) {
        return "unclassified";
    }
    const categories = new Set(rooms.map((id) => ROOM_INVENTORY_MAP.get(id).category));
    return categories.size > 1 ? "mixed" : [...categories][0];
};
const roomsForSegment = (record, segment) => [
    ...new Set((0, commercialSegmentHelpers_1.commercialRoomSlices)(record)
        .filter((slice) => !segment ||
        (new Date(slice.from) < new Date(segment.to) &&
            new Date(slice.to) > new Date(segment.from)))
        .flatMap((slice) => slice.roomIds)),
];
const isRoundingAdjustment = (transaction) => transaction.type === "adjustment" &&
    (transaction.reasonOfAdjustment === "rounding" ||
        /rounding/i.test(transaction.note || ""));
const transactionTargetsSegment = (transaction, segment) => {
    const currentSegmentId = segId(segment);
    return ((Boolean(currentSegmentId) &&
        transaction.commercialSegmentId === currentSegmentId) ||
        transaction.relatedTransactionId === segment.transactionId ||
        txId(transaction) === segment.transactionId);
};
const targetSegmentForTransaction = (transaction, segments, transactions = []) => {
    const visited = new Set();
    let current = transaction;
    while (current && !visited.has(current)) {
        visited.add(current);
        const explicit = segments.find((segment) => transactionTargetsSegment(current, segment));
        if (explicit)
            return explicit;
        if (!current.relatedTransactionId)
            break;
        current = transactions.find((candidate) => txId(candidate) === current.relatedTransactionId);
    }
    if (REDUCTION_TYPES.has(transaction.type) ||
        (PAYMENT_EVENT_TYPES.has(transaction.type) &&
            transaction.relatedTransactionType === "roomCharge")) {
        return segments.find((segment) => segment.kind === "original");
    }
    return undefined;
};
const isNonRoundingRoomAdjustment = (transaction) => transaction.type === "adjustment" &&
    !isRoundingAdjustment(transaction) &&
    (transaction.relatedTransactionType === "roomCharge" ||
        Boolean(transaction.relatedTransactionId) ||
        Boolean(transaction.commercialSegmentId));
/** Allocates paid amounts in exact integer satang against a non-negative target amount. */
const normalizePaidAmountsSatang = (rawSatang, targetSatang) => {
    const normalized = emptySatangPayments();
    const safeTarget = Math.max(0, targetSatang);
    const positive = PAID_METHODS.map((method) => ({
        method,
        amount: Math.max(0, rawSatang[method] || 0),
    })).filter(({ amount }) => amount > 0);
    const rawCollected = positive.reduce((sum, item) => sum + item.amount, 0);
    const collectedTarget = Math.min(rawCollected, safeTarget);
    if (rawCollected > 0 && collectedTarget > 0) {
        let allocated = 0;
        positive.forEach(({ method, amount }, index) => {
            const isLast = index === positive.length - 1;
            const share = isLast
                ? collectedTarget - allocated
                : Math.round((amount / rawCollected) * collectedTarget);
            normalized[method] = share;
            allocated += share;
        });
    }
    const unpaidSatang = Math.max(0, safeTarget - collectedTarget);
    normalized.Unpaid = unpaidSatang;
    return {
        paymentAmountsSatang: normalized,
        collectedSatang: collectedTarget,
        unpaidSatang,
    };
};
exports.normalizePaidAmountsSatang = normalizePaidAmountsSatang;
const primaryMethodFromSatang = (paymentAmountsSatang, fallback) => {
    let bestMethod = fallback;
    let bestVal = -1;
    for (const method of ALL_METHODS) {
        const val = Math.abs(paymentAmountsSatang[method] || 0);
        if (val > bestVal) {
            bestVal = val;
            bestMethod = method;
        }
    }
    return bestVal > 0 ? bestMethod : fallback;
};
const serviceCategoryForType = (type, isStandalone) => {
    if (isStandalone)
        return "standalone_sale";
    if (TOUR_TYPES.has(type))
        return "service_tour";
    if (RENTAL_TYPES.has(type))
        return "service_rental";
    return "service_other";
};
const effectiveBookingProjection = (record) => {
    const source = plainBooking(record);
    const sourceTransactions = (source.transactions || []).map(plainTransaction);
    return {
        ...source,
        roomStays: (source.roomStays || []).map((stay) => ({
            ...stay,
            roomIds: stay.roomIds?.length ? stay.roomIds : stay.roomId ? [stay.roomId] : [],
        })),
        transactions: [
            ...(0, transactionCorrections_1.projectEffectiveTransactions)(sourceTransactions.filter((t) => t.type !== "adjustment"), source.transactionCorrections || []),
            ...sourceTransactions.filter((t) => t.type === "adjustment"),
        ],
    };
};
const inWindow = (date, start, end) => date >= start && date < end;
const signedAdjustmentSatang = (transaction) => {
    const dir = (0, financeHelpers_1.transactionDirection)(transaction);
    const abs = (0, exports.toSatang)(Math.abs(transaction.amount || 0));
    if (dir === "out")
        return -abs;
    if (transaction.direction === undefined && (transaction.amount || 0) < 0)
        return -abs;
    return abs;
};
/**
 * MongoDB query matching all bookings that can contribute canonical revenue in [start, end).
 */
const canonicalRevenueBookingQuery = (start, end) => ({
    voided: { $ne: true },
    $or: [
        // Active accommodation stays & extensions starting in [start, end)
        {
            status: { $nin: ["cancelled", "noShow"] },
            $or: [
                { commercialSegments: { $elemMatch: { from: { $gte: start, $lt: end } } } },
                { checkIn: { $gte: start, $lt: end } },
            ],
        },
        // No-show fees recognized in [start, end)
        {
            status: "noShow",
            $or: [
                { "resolution.resolvedAt": { $gte: start, $lt: end } },
                {
                    "resolution.resolvedAt": { $exists: false },
                    checkIn: { $gte: start, $lt: end },
                },
            ],
        },
        // Cancellation fees recognized in [start, end)
        {
            status: "cancelled",
            $or: [
                { "cancellation.cancelledAt": { $gte: start, $lt: end } },
                { "resolution.resolvedAt": { $gte: start, $lt: end } },
                {
                    "cancellation.cancelledAt": { $exists: false },
                    checkIn: { $gte: start, $lt: end },
                },
            ],
        },
        // Services, surcharges, rounding, adjustments, or kept deposits dated in [start, end)
        {
            transactions: {
                $elemMatch: {
                    type: {
                        $in: [
                            ...exports.CANONICAL_SERVICE_TYPES,
                            "cardSurcharge",
                            "adjustment",
                            "depositKept",
                            "roomRefund",
                            "roomChargeWriteOff",
                            "compensation",
                        ],
                    },
                    createdAt: { $gte: start, $lt: end },
                },
            },
        },
    ],
});
exports.canonicalRevenueBookingQuery = canonicalRevenueBookingQuery;
const canonicalRevenueStandaloneSaleQuery = (start, end) => ({
    transactions: {
        $elemMatch: {
            type: {
                $in: [...exports.CANONICAL_SERVICE_TYPES, "cardSurcharge", "adjustment"],
            },
            createdAt: { $gte: start, $lt: end },
        },
    },
});
exports.canonicalRevenueStandaloneSaleQuery = canonicalRevenueStandaloneSaleQuery;
const buildFeePaymentSummary = (transactions) => {
    const rawPaid = emptySatangPayments();
    let paidInSatang = 0;
    let refundsSatang = 0;
    let writeOffSatang = 0;
    for (const t of transactions) {
        if (t.type === "roomCharge") {
            if (t.paymentMethod !== "Unpaid") {
                const satang = (0, exports.toSatang)(Math.abs(t.amount || 0));
                paidInSatang += satang;
                rawPaid[t.paymentMethod] += satang;
            }
            continue;
        }
        if (t.type === "depositKept") {
            const satang = (0, exports.toSatang)(Math.abs(t.amount || 0));
            if (t.paymentMethod !== "Unpaid") {
                paidInSatang += satang;
                rawPaid[t.paymentMethod] += satang;
            }
            continue;
        }
        if (PAYMENT_EVENT_TYPES.has(t.type) &&
            t.paymentMethod !== "Unpaid" &&
            (!t.relatedTransactionType || t.relatedTransactionType === "roomCharge")) {
            const signed = (0, exports.toSatang)((0, financeHelpers_1.transactionSignedAmount)(t));
            paidInSatang += signed;
            rawPaid[t.paymentMethod] += signed;
            continue;
        }
        if (REFUND_ONLY_TYPES.has(t.type)) {
            const satang = (0, exports.toSatang)(Math.abs(t.amount || 0));
            refundsSatang += satang;
            if (t.paymentMethod !== "Unpaid" && (0, financeHelpers_1.transactionDirection)(t) === "out") {
                rawPaid[t.paymentMethod] -= satang;
            }
            continue;
        }
        if (t.type === "roomChargeWriteOff") {
            writeOffSatang += (0, exports.toSatang)(Math.abs(t.amount || 0));
        }
    }
    return {
        rawPaid,
        paidInSatang: Math.max(0, paidInSatang),
        refundsSatang,
        writeOffSatang,
        netPaidSatang: Math.max(0, paidInSatang - refundsSatang),
    };
};
const buildCanonicalRevenueEntries = (records, start, end) => {
    const entries = [];
    const seenIds = new Set();
    const pushEntry = (entry) => {
        if (seenIds.has(entry.id))
            return;
        seenIds.add(entry.id);
        entries.push(entry);
    };
    for (const rawRecord of records) {
        const source = plainBooking(rawRecord);
        if (source.voided)
            continue;
        const standalone = isStandaloneRecord(source);
        const saleId = source.saleId;
        const currentBooking = effectiveBookingProjection(source);
        const transactions = currentBooking.transactions || [];
        const segments = standalone ? [] : (0, commercialSegmentHelpers_1.effectiveCommercialSegments)(currentBooking);
        const isCancelled = !standalone && currentBooking.status === "cancelled";
        const isNoShow = !standalone && currentBooking.status === "noShow";
        // --- 1. ACTIVE ACCOMMODATION & STAY-LINKED REDUCTIONS / ROOM ADJUSTMENTS ---
        const handledTransactionIds = new Set();
        const handledTransactions = new Set();
        if (!standalone && !isCancelled && !isNoShow) {
            const roomCharges = new Map(transactions
                .filter((t) => t.type === "roomCharge")
                .map((t) => [txId(t), t]));
            const reductionsBySegment = new Map();
            const roomAdjBySegment = new Map();
            const paymentsBySegment = new Map();
            segments.forEach((seg) => {
                reductionsBySegment.set(seg.transactionId, []);
                roomAdjBySegment.set(seg.transactionId, []);
                paymentsBySegment.set(seg.transactionId, emptySatangPayments());
            });
            for (const transaction of transactions) {
                if (transaction.type === "roomCharge")
                    continue;
                const targetSeg = targetSegmentForTransaction(transaction, segments, transactions);
                if (!targetSeg)
                    continue;
                if (isNonRoundingRoomAdjustment(transaction)) {
                    const satang = (0, exports.toSatang)(Math.abs(transaction.amount || 0));
                    const dir = (0, financeHelpers_1.transactionDirection)(transaction);
                    if (dir === "out") {
                        reductionsBySegment.get(targetSeg.transactionId)?.push({
                            transaction,
                            amountSatang: satang,
                        });
                    }
                    else {
                        roomAdjBySegment.get(targetSeg.transactionId)?.push({
                            transaction,
                            amountSatang: satang,
                        });
                    }
                    handledTransactions.add(transaction);
                    if (txId(transaction))
                        handledTransactionIds.add(txId(transaction));
                    continue;
                }
                if (REDUCTION_TYPES.has(transaction.type)) {
                    const satang = (0, exports.toSatang)(Math.abs(transaction.amount || 0));
                    reductionsBySegment.get(targetSeg.transactionId)?.push({
                        transaction,
                        amountSatang: satang,
                    });
                    handledTransactions.add(transaction);
                    if (txId(transaction))
                        handledTransactionIds.add(txId(transaction));
                    continue;
                }
                if (PAYMENT_EVENT_TYPES.has(transaction.type) &&
                    transaction.paymentMethod !== "Unpaid") {
                    const pMap = paymentsBySegment.get(targetSeg.transactionId);
                    if (pMap) {
                        pMap[transaction.paymentMethod] += (0, exports.toSatang)((0, financeHelpers_1.transactionSignedAmount)(transaction));
                    }
                }
            }
            for (const segment of segments) {
                const segmentStart = new Date(segment.from);
                if (!inWindow(segmentStart, start, end))
                    continue;
                const roomCharge = roomCharges.get(segment.transactionId) ||
                    {
                        _id: segment.transactionId,
                        type: "roomCharge",
                        paymentMethod: "Unpaid",
                        amount: segment.amount,
                        platformId: segment.platformId,
                        commercialSegmentId: segId(segment) || undefined,
                        createdAt: segment.createdAt,
                        createdBy: segment.createdBy,
                        note: segment.note,
                    };
                const baseRoomSatang = (0, exports.toSatang)(Math.abs(roomCharge.amount ?? segment.amount ?? 0));
                const roomAdjs = roomAdjBySegment.get(segment.transactionId) || [];
                const reductions = reductionsBySegment.get(segment.transactionId) || [];
                const roomAdjSatang = roomAdjs.reduce((s, a) => s + a.amountSatang, 0);
                const reductionSatang = reductions.reduce((s, r) => s + r.amountSatang, 0);
                const netSegmentSatang = baseRoomSatang + roomAdjSatang - reductionSatang;
                const rawPayments = paymentsBySegment.get(segment.transactionId) || emptySatangPayments();
                if (roomCharge.paymentMethod !== "Unpaid") {
                    rawPayments[roomCharge.paymentMethod] += baseRoomSatang;
                }
                // Export allocates the gross charge and lists each signed adjustment separately.
                const grossRoomAmountsByMethodSatang = roomAdjs.length || reductions.length
                    ? (0, exports.normalizePaidAmountsSatang)(rawPayments, baseRoomSatang).paymentAmountsSatang
                    : undefined;
                for (const { transaction } of roomAdjs) {
                    if (transaction.paymentMethod !== "Unpaid") {
                        rawPayments[transaction.paymentMethod] += (0, exports.toSatang)((0, financeHelpers_1.transactionSignedAmount)(transaction));
                    }
                }
                for (const { transaction, amountSatang } of reductions) {
                    if (transaction.paymentMethod !== "Unpaid" && (0, financeHelpers_1.transactionDirection)(transaction) === "out") {
                        rawPayments[transaction.paymentMethod] -= amountSatang;
                    }
                }
                const { paymentAmountsSatang, collectedSatang, unpaidSatang } = (0, exports.normalizePaidAmountsSatang)(rawPayments, netSegmentSatang);
                const rooms = roomsForSegment(currentBooking, segment);
                const roomCategory = classifyRooms(rooms);
                const revDateKey = (0, businessDateHelpers_1.businessDateKey)(segmentStart);
                pushEntry({
                    id: `room:${currentBooking.bookingId}:${segment.transactionId}`,
                    group: "accommodation",
                    category: segment.kind === "extension"
                        ? "accommodation_extension"
                        : "accommodation_original",
                    sourceType: "booking",
                    bookingId: currentBooking.bookingId,
                    channelBookingId: segment.channelBookingId || currentBooking.bookingId,
                    platformId: segment.platformId,
                    transactionType: "roomCharge",
                    transactionId: txId(roomCharge) || segment.transactionId,
                    segmentId: segId(segment) || undefined,
                    stayChargeKind: segment.kind,
                    revenueDate: segmentStart,
                    revenueDateKey: revDateKey,
                    stayFrom: segmentStart,
                    stayTo: new Date(segment.to),
                    rooms,
                    roomCategory,
                    amountSatang: baseRoomSatang,
                    amount: (0, exports.fromSatang)(baseRoomSatang),
                    collectedSatang,
                    collected: (0, exports.fromSatang)(collectedSatang),
                    unpaidSatang,
                    unpaid: (0, exports.fromSatang)(unpaidSatang),
                    paymentMethod: roomCharge.paymentMethod,
                    grossRoomAmountsByMethodSatang,
                    paymentAmountsSatang,
                    paymentAmounts: satangPaymentsToBaht(paymentAmountsSatang),
                    createdBy: segment.createdBy || roomCharge.createdBy || currentBooking.staffUsername,
                    note: segment.note || roomCharge.note || currentBooking.note || "",
                    booking: currentBooking,
                    transaction: roomCharge,
                    segment,
                });
                roomAdjs.forEach((adj, idx) => {
                    const zeroPayments = emptySatangPayments();
                    pushEntry({
                        id: `roomAdj:${currentBooking.bookingId}:${txId(adj.transaction) || `${segment.transactionId}:${idx}`}`,
                        group: "adjustments",
                        category: "adjustment_other",
                        sourceType: "booking",
                        bookingId: currentBooking.bookingId,
                        channelBookingId: segment.channelBookingId || currentBooking.bookingId,
                        platformId: segment.platformId,
                        transactionType: adj.transaction.type,
                        transactionId: txId(adj.transaction) || undefined,
                        segmentId: segId(segment) || undefined,
                        revenueDate: segmentStart,
                        revenueDateKey: revDateKey,
                        stayFrom: segmentStart,
                        stayTo: new Date(segment.to),
                        rooms,
                        roomCategory,
                        amountSatang: adj.amountSatang,
                        amount: (0, exports.fromSatang)(adj.amountSatang),
                        collectedSatang: 0,
                        collected: 0,
                        unpaidSatang: 0,
                        unpaid: 0,
                        paymentMethod: adj.transaction.paymentMethod,
                        paymentAmountsSatang: zeroPayments,
                        paymentAmounts: satangPaymentsToBaht(zeroPayments),
                        createdBy: adj.transaction.createdBy || currentBooking.staffUsername,
                        note: adj.transaction.note || "",
                        booking: currentBooking,
                        transaction: adj.transaction,
                        segment,
                    });
                });
                reductions.forEach((red, idx) => {
                    const zeroPayments = emptySatangPayments();
                    pushEntry({
                        id: `reduction:${currentBooking.bookingId}:${txId(red.transaction) || `${segment.transactionId}:${idx}`}`,
                        group: "adjustments",
                        category: "adjustment_discount_refund",
                        sourceType: "booking",
                        bookingId: currentBooking.bookingId,
                        channelBookingId: segment.channelBookingId || currentBooking.bookingId,
                        platformId: segment.platformId,
                        transactionType: red.transaction.type,
                        transactionId: txId(red.transaction) || undefined,
                        segmentId: segId(segment) || undefined,
                        revenueDate: segmentStart,
                        revenueDateKey: revDateKey,
                        stayFrom: segmentStart,
                        stayTo: new Date(segment.to),
                        rooms,
                        roomCategory,
                        amountSatang: -red.amountSatang,
                        amount: (0, exports.fromSatang)(-red.amountSatang),
                        collectedSatang: 0,
                        collected: 0,
                        unpaidSatang: 0,
                        unpaid: 0,
                        paymentMethod: red.transaction.paymentMethod,
                        paymentAmountsSatang: zeroPayments,
                        paymentAmounts: satangPaymentsToBaht(zeroPayments),
                        createdBy: red.transaction.createdBy || currentBooking.staffUsername,
                        note: red.transaction.note || "",
                        booking: currentBooking,
                        transaction: red.transaction,
                        segment,
                    });
                });
            }
        }
        // --- 2. NO-SHOW FEE ENTITLEMENT ---
        if (isNoShow) {
            const recognitionDate = currentBooking.resolution?.resolvedAt
                ? new Date(currentBooking.resolution.resolvedAt)
                : new Date(currentBooking.checkIn);
            if (inWindow(recognitionDate, start, end)) {
                const feeCalc = buildFeePaymentSummary(transactions);
                const entitledSatang = feeCalc.netPaidSatang;
                if (entitledSatang > 0) {
                    const { paymentAmountsSatang, collectedSatang, unpaidSatang } = (0, exports.normalizePaidAmountsSatang)(feeCalc.rawPaid, entitledSatang);
                    const rooms = roomsForSegment(currentBooking);
                    pushEntry({
                        id: `noshow:${currentBooking.bookingId}`,
                        group: "other",
                        category: "no_show_fee",
                        sourceType: "booking",
                        bookingId: currentBooking.bookingId,
                        channelBookingId: currentBooking.bookingId,
                        platformId: currentBooking.platformId,
                        transactionType: "noShowFee",
                        revenueDate: recognitionDate,
                        revenueDateKey: (0, businessDateHelpers_1.businessDateKey)(recognitionDate),
                        stayFrom: new Date(currentBooking.checkIn),
                        stayTo: new Date(currentBooking.checkOut),
                        rooms,
                        roomCategory: classifyRooms(rooms),
                        amountSatang: entitledSatang,
                        amount: (0, exports.fromSatang)(entitledSatang),
                        collectedSatang,
                        collected: (0, exports.fromSatang)(collectedSatang),
                        unpaidSatang,
                        unpaid: (0, exports.fromSatang)(unpaidSatang),
                        paymentMethod: primaryMethodFromSatang(paymentAmountsSatang, "OTA"),
                        paymentAmountsSatang,
                        paymentAmounts: satangPaymentsToBaht(paymentAmountsSatang),
                        createdBy: currentBooking.resolution?.resolvedByStaffUsername ||
                            currentBooking.staffUsername,
                        note: currentBooking.resolution?.note || currentBooking.note || "No-show fee",
                        booking: currentBooking,
                    });
                }
            }
        }
        // --- 3. CANCELLATION FEE ENTITLEMENT ---
        if (isCancelled) {
            const recognitionDate = currentBooking.cancellation?.cancelledAt
                ? new Date(currentBooking.cancellation.cancelledAt)
                : currentBooking.resolution?.resolvedAt
                    ? new Date(currentBooking.resolution.resolvedAt)
                    : new Date(currentBooking.checkIn);
            if (inWindow(recognitionDate, start, end)) {
                const feeCalc = buildFeePaymentSummary(transactions);
                const cancellationType = currentBooking.cancellation?.cancellationType;
                const explicitKeptSatang = typeof currentBooking.cancellation?.keptAmount === "number"
                    ? (0, exports.toSatang)(Math.max(0, currentBooking.cancellation.keptAmount))
                    : null;
                let entitledSatang = 0;
                if (cancellationType === "refundable") {
                    // Fully refunded -> 0; partially refunded -> retained net paid amount
                    entitledSatang = feeCalc.netPaidSatang;
                }
                else if (cancellationType === "non_refundable") {
                    if (feeCalc.paidInSatang > 0) {
                        entitledSatang =
                            explicitKeptSatang !== null
                                ? Math.min(explicitKeptSatang, feeCalc.netPaidSatang)
                                : feeCalc.netPaidSatang;
                    }
                    else if (explicitKeptSatang !== null && explicitKeptSatang > 0) {
                        // Established unpaid non-refundable cancellation fee
                        entitledSatang = Math.max(0, explicitKeptSatang - feeCalc.refundsSatang - feeCalc.writeOffSatang);
                    }
                }
                else {
                    // "no_payment_received" or legacy cancelled without metadata: conservative net paid or explicit kept
                    entitledSatang = Math.max(feeCalc.netPaidSatang, explicitKeptSatang !== null
                        ? Math.max(0, explicitKeptSatang - feeCalc.refundsSatang - feeCalc.writeOffSatang)
                        : 0);
                }
                if (entitledSatang > 0) {
                    const { paymentAmountsSatang, collectedSatang, unpaidSatang } = (0, exports.normalizePaidAmountsSatang)(feeCalc.rawPaid, entitledSatang);
                    const rooms = roomsForSegment(currentBooking);
                    pushEntry({
                        id: `cancel:${currentBooking.bookingId}`,
                        group: "other",
                        category: "cancellation_fee",
                        sourceType: "booking",
                        bookingId: currentBooking.bookingId,
                        channelBookingId: currentBooking.bookingId,
                        platformId: currentBooking.platformId,
                        transactionType: "cancellationFee",
                        revenueDate: recognitionDate,
                        revenueDateKey: (0, businessDateHelpers_1.businessDateKey)(recognitionDate),
                        stayFrom: new Date(currentBooking.checkIn),
                        stayTo: new Date(currentBooking.checkOut),
                        rooms,
                        roomCategory: classifyRooms(rooms),
                        amountSatang: entitledSatang,
                        amount: (0, exports.fromSatang)(entitledSatang),
                        collectedSatang,
                        collected: (0, exports.fromSatang)(collectedSatang),
                        unpaidSatang,
                        unpaid: (0, exports.fromSatang)(unpaidSatang),
                        paymentMethod: primaryMethodFromSatang(paymentAmountsSatang, unpaidSatang > 0 ? "Unpaid" : "OTA"),
                        paymentAmountsSatang,
                        paymentAmounts: satangPaymentsToBaht(paymentAmountsSatang),
                        createdBy: currentBooking.cancellation?.cancelledByStaffUsername ||
                            currentBooking.staffUsername,
                        note: currentBooking.note || "Cancellation fee",
                        booking: currentBooking,
                    });
                }
            }
        }
        // --- 4. SERVICES & STANDALONE SALES (on service sale date) ---
        const inWindowServices = transactions.filter((t) => {
            if (!SERVICE_TYPE_SET.has(t.type) || !t.createdAt)
                return false;
            return inWindow(new Date(t.createdAt), start, end);
        });
        for (const transaction of inWindowServices) {
            const id = txId(transaction);
            const sameTypeServices = inWindowServices.filter((candidate) => candidate.type === transaction.type);
            const rawPayments = emptySatangPayments();
            const grossSatang = (0, exports.toSatang)(Math.abs(transaction.amount || 0));
            if (transaction.paymentMethod !== "Unpaid") {
                rawPayments[transaction.paymentMethod] += grossSatang;
            }
            for (const payment of transactions) {
                if (!PAYMENT_EVENT_TYPES.has(payment.type) || payment.paymentMethod === "Unpaid") {
                    continue;
                }
                const linkedById = Boolean(id) && payment.relatedTransactionId === id;
                const unambiguousLegacy = !payment.relatedTransactionId &&
                    payment.relatedTransactionType === transaction.type &&
                    sameTypeServices.length === 1;
                if (!linkedById && !unambiguousLegacy)
                    continue;
                rawPayments[payment.paymentMethod] += (0, exports.toSatang)((0, financeHelpers_1.transactionSignedAmount)(payment));
            }
            const { paymentAmountsSatang, collectedSatang, unpaidSatang } = (0, exports.normalizePaidAmountsSatang)(rawPayments, grossSatang);
            const revDate = new Date(transaction.createdAt);
            const platformId = standalone
                ? "WALK"
                : (0, commercialSegmentHelpers_1.transactionPlatformId)(currentBooking, transaction);
            pushEntry({
                id: `${standalone ? "standalone" : "service"}:${saleId || currentBooking.bookingId}:${id || revDate.getTime()}`,
                group: "services",
                category: serviceCategoryForType(transaction.type, standalone),
                sourceType: standalone ? "standaloneSale" : "booking",
                bookingId: standalone ? undefined : currentBooking.bookingId,
                saleId: standalone ? saleId : undefined,
                channelBookingId: standalone ? saleId : currentBooking.bookingId,
                platformId,
                transactionType: transaction.type,
                transactionId: id || undefined,
                revenueDate: revDate,
                revenueDateKey: (0, businessDateHelpers_1.businessDateKey)(revDate),
                stayFrom: standalone ? undefined : new Date(currentBooking.checkIn),
                stayTo: standalone ? undefined : new Date(currentBooking.checkOut),
                rooms: [],
                amountSatang: grossSatang,
                amount: (0, exports.fromSatang)(grossSatang),
                collectedSatang,
                collected: (0, exports.fromSatang)(collectedSatang),
                unpaidSatang,
                unpaid: (0, exports.fromSatang)(unpaidSatang),
                paymentMethod: primaryMethodFromSatang(paymentAmountsSatang, transaction.paymentMethod),
                paymentAmountsSatang,
                paymentAmounts: satangPaymentsToBaht(paymentAmountsSatang),
                createdBy: transaction.createdBy || currentBooking.staffUsername,
                note: transaction.note || "",
                booking: currentBooking,
                transaction,
            });
        }
        // --- 5. CARD SURCHARGES (on charge transaction date, included separately in Other Revenue) ---
        transactions.forEach((transaction, txIndex) => {
            if (transaction.type !== "cardSurcharge")
                return;
            const revDate = transaction.createdAt
                ? new Date(transaction.createdAt)
                : new Date(currentBooking.checkIn);
            if (!inWindow(revDate, start, end))
                return;
            const satang = (0, exports.toSatang)(Math.abs(transaction.amount || 0));
            if (satang <= 0)
                return;
            const rawPayments = emptySatangPayments();
            if (transaction.paymentMethod !== "Unpaid") {
                rawPayments[transaction.paymentMethod] += satang;
            }
            const { paymentAmountsSatang, collectedSatang, unpaidSatang } = (0, exports.normalizePaidAmountsSatang)(rawPayments, satang);
            const id = txId(transaction);
            const platformId = standalone
                ? "WALK"
                : (0, commercialSegmentHelpers_1.transactionPlatformId)(currentBooking, transaction);
            pushEntry({
                id: `surcharge:${saleId || currentBooking.bookingId}:${id || `${revDate.getTime()}:${txIndex}`}`,
                group: "other",
                category: "card_surcharge",
                sourceType: standalone ? "standaloneSale" : "booking",
                bookingId: standalone ? undefined : currentBooking.bookingId,
                saleId: standalone ? saleId : undefined,
                channelBookingId: standalone ? saleId : currentBooking.bookingId,
                platformId,
                transactionType: "cardSurcharge",
                transactionId: id || undefined,
                revenueDate: revDate,
                revenueDateKey: (0, businessDateHelpers_1.businessDateKey)(revDate),
                stayFrom: standalone ? undefined : new Date(currentBooking.checkIn),
                stayTo: standalone ? undefined : new Date(currentBooking.checkOut),
                rooms: [],
                amountSatang: satang,
                amount: (0, exports.fromSatang)(satang),
                collectedSatang,
                collected: (0, exports.fromSatang)(collectedSatang),
                unpaidSatang,
                unpaid: (0, exports.fromSatang)(unpaidSatang),
                paymentMethod: transaction.paymentMethod,
                paymentAmountsSatang,
                paymentAmounts: satangPaymentsToBaht(paymentAmountsSatang),
                createdBy: transaction.createdBy || currentBooking.staffUsername,
                note: transaction.note || "",
                booking: currentBooking,
                transaction,
            });
        });
        // --- 6. CASH ROUNDING & UNHANDLED ADJUSTMENTS / KEPT DEPOSITS ON ACTIVE STAYS ---
        transactions.forEach((transaction, txIndex) => {
            const id = txId(transaction);
            if (handledTransactions.has(transaction) || (id && handledTransactionIds.has(id)))
                return;
            if (isRoundingAdjustment(transaction)) {
                const revDate = transaction.createdAt
                    ? new Date(transaction.createdAt)
                    : new Date(currentBooking.checkIn);
                if (!inWindow(revDate, start, end))
                    return;
                const satang = signedAdjustmentSatang(transaction);
                if (satang === 0)
                    return;
                const paymentAmountsSatang = emptySatangPayments();
                let collectedSatang = 0;
                let unpaidSatang = 0;
                if (transaction.paymentMethod !== "Unpaid") {
                    paymentAmountsSatang[transaction.paymentMethod] = satang;
                    collectedSatang = satang;
                }
                else {
                    paymentAmountsSatang.Unpaid = Math.max(0, satang);
                    unpaidSatang = Math.max(0, satang);
                }
                const platformId = standalone
                    ? "WALK"
                    : (0, commercialSegmentHelpers_1.transactionPlatformId)(currentBooking, transaction);
                const rooms = standalone ? [] : roomsForSegment(currentBooking);
                pushEntry({
                    id: `rounding:${saleId || currentBooking.bookingId}:${id || `${revDate.getTime()}:${txIndex}`}`,
                    group: "adjustments",
                    category: "adjustment_rounding",
                    sourceType: standalone ? "standaloneSale" : "booking",
                    bookingId: standalone ? undefined : currentBooking.bookingId,
                    saleId: standalone ? saleId : undefined,
                    channelBookingId: standalone ? saleId : currentBooking.bookingId,
                    platformId,
                    transactionType: "adjustment",
                    transactionId: id || undefined,
                    revenueDate: revDate,
                    revenueDateKey: (0, businessDateHelpers_1.businessDateKey)(revDate),
                    stayFrom: standalone ? undefined : new Date(currentBooking.checkIn),
                    stayTo: standalone ? undefined : new Date(currentBooking.checkOut),
                    rooms,
                    roomCategory: standalone ? undefined : classifyRooms(rooms),
                    amountSatang: satang,
                    amount: (0, exports.fromSatang)(satang),
                    collectedSatang,
                    collected: (0, exports.fromSatang)(collectedSatang),
                    unpaidSatang,
                    unpaid: (0, exports.fromSatang)(unpaidSatang),
                    paymentMethod: transaction.paymentMethod,
                    paymentAmountsSatang,
                    paymentAmounts: satangPaymentsToBaht(paymentAmountsSatang),
                    createdBy: transaction.createdBy || currentBooking.staffUsername,
                    note: transaction.note || "Cash rounding adjustment",
                    booking: currentBooking,
                    transaction,
                });
                return;
            }
            // Unlinked non-rounding adjustments (e.g., standalone or general booking adjustments)
            if (transaction.type === "adjustment" && !isCancelled && !isNoShow) {
                const revDate = transaction.createdAt
                    ? new Date(transaction.createdAt)
                    : new Date(currentBooking.checkIn);
                if (!inWindow(revDate, start, end))
                    return;
                const satang = signedAdjustmentSatang(transaction);
                if (satang === 0)
                    return;
                const paymentAmountsSatang = emptySatangPayments();
                let collectedSatang = 0;
                let unpaidSatang = 0;
                if (transaction.paymentMethod !== "Unpaid") {
                    paymentAmountsSatang[transaction.paymentMethod] = satang;
                    collectedSatang = satang;
                }
                else {
                    paymentAmountsSatang.Unpaid = Math.max(0, satang);
                    unpaidSatang = Math.max(0, satang);
                }
                const platformId = standalone
                    ? "WALK"
                    : (0, commercialSegmentHelpers_1.transactionPlatformId)(currentBooking, transaction);
                pushEntry({
                    id: `adj:${saleId || currentBooking.bookingId}:${id || `${revDate.getTime()}:${txIndex}`}`,
                    group: "adjustments",
                    category: satang < 0 ? "adjustment_discount_refund" : "adjustment_other",
                    sourceType: standalone ? "standaloneSale" : "booking",
                    bookingId: standalone ? undefined : currentBooking.bookingId,
                    saleId: standalone ? saleId : undefined,
                    channelBookingId: standalone ? saleId : currentBooking.bookingId,
                    platformId,
                    transactionType: "adjustment",
                    transactionId: id || undefined,
                    revenueDate: revDate,
                    revenueDateKey: (0, businessDateHelpers_1.businessDateKey)(revDate),
                    stayFrom: standalone ? undefined : new Date(currentBooking.checkIn),
                    stayTo: standalone ? undefined : new Date(currentBooking.checkOut),
                    rooms: [],
                    amountSatang: satang,
                    amount: (0, exports.fromSatang)(satang),
                    collectedSatang,
                    collected: (0, exports.fromSatang)(collectedSatang),
                    unpaidSatang,
                    unpaid: (0, exports.fromSatang)(unpaidSatang),
                    paymentMethod: transaction.paymentMethod,
                    paymentAmountsSatang,
                    paymentAmounts: satangPaymentsToBaht(paymentAmountsSatang),
                    createdBy: transaction.createdBy || currentBooking.staffUsername,
                    note: transaction.note || "",
                    booking: currentBooking,
                    transaction,
                });
                return;
            }
            // Kept deposit on active stays (cancelled/noShow already rolled depositKept into fee entitlement)
            if (transaction.type === "depositKept" && !isCancelled && !isNoShow) {
                const revDate = transaction.createdAt
                    ? new Date(transaction.createdAt)
                    : new Date(currentBooking.checkIn);
                if (!inWindow(revDate, start, end))
                    return;
                const satang = (0, exports.toSatang)(Math.abs(transaction.amount || 0));
                if (satang <= 0)
                    return;
                const rawPayments = emptySatangPayments();
                if (transaction.paymentMethod !== "Unpaid") {
                    rawPayments[transaction.paymentMethod] += satang;
                }
                const { paymentAmountsSatang, collectedSatang, unpaidSatang } = (0, exports.normalizePaidAmountsSatang)(rawPayments, satang);
                pushEntry({
                    id: `depositKept:${currentBooking.bookingId}:${id || `${revDate.getTime()}:${txIndex}`}`,
                    group: "adjustments",
                    category: "adjustment_other",
                    sourceType: "booking",
                    bookingId: currentBooking.bookingId,
                    channelBookingId: currentBooking.bookingId,
                    platformId: (0, commercialSegmentHelpers_1.transactionPlatformId)(currentBooking, transaction),
                    transactionType: "depositKept",
                    transactionId: id || undefined,
                    revenueDate: revDate,
                    revenueDateKey: (0, businessDateHelpers_1.businessDateKey)(revDate),
                    stayFrom: new Date(currentBooking.checkIn),
                    stayTo: new Date(currentBooking.checkOut),
                    rooms: [],
                    amountSatang: satang,
                    amount: (0, exports.fromSatang)(satang),
                    collectedSatang,
                    collected: (0, exports.fromSatang)(collectedSatang),
                    unpaidSatang,
                    unpaid: (0, exports.fromSatang)(unpaidSatang),
                    paymentMethod: transaction.paymentMethod,
                    paymentAmountsSatang,
                    paymentAmounts: satangPaymentsToBaht(paymentAmountsSatang),
                    createdBy: transaction.createdBy || currentBooking.staffUsername,
                    note: transaction.note || "Forfeited deposit",
                    booking: currentBooking,
                    transaction,
                });
            }
        });
    }
    return entries;
};
exports.buildCanonicalRevenueEntries = buildCanonicalRevenueEntries;
const summarizeCanonicalRevenue = (records, start, end) => {
    const entries = (0, exports.buildCanonicalRevenueEntries)(records, start, end);
    const byGroupSatang = {
        accommodation: 0,
        services: 0,
        other: 0,
        adjustments: 0,
    };
    const byCategorySatang = emptyCategorySatang();
    const paymentAmountsSatang = emptySatangPayments();
    let totalRevenueSatang = 0;
    let collectedRevenueSatang = 0;
    let unpaidRevenueSatang = 0;
    let accommodationRevenueSatang = 0;
    let grossRoomSatang = 0;
    let grossServiceSatang = 0;
    let reductionsSatang = 0;
    for (const entry of entries) {
        totalRevenueSatang += entry.amountSatang;
        collectedRevenueSatang += entry.collectedSatang;
        unpaidRevenueSatang += entry.unpaidSatang;
        byGroupSatang[entry.group] += entry.amountSatang;
        byCategorySatang[entry.category] += entry.amountSatang;
        for (const method of ALL_METHODS) {
            paymentAmountsSatang[method] += entry.paymentAmountsSatang[method] || 0;
        }
        if (entry.group === "accommodation") {
            accommodationRevenueSatang += entry.amountSatang;
            grossRoomSatang += entry.amountSatang;
        }
        else if (entry.group === "services") {
            grossServiceSatang += entry.amountSatang;
        }
        else if (entry.group === "adjustments") {
            if (entry.segment) {
                // Stay-linked room adjustments & reductions adjust net accommodation revenue (for ADR/RevPAB)
                accommodationRevenueSatang += entry.amountSatang;
            }
            if (entry.amountSatang < 0) {
                reductionsSatang += Math.abs(entry.amountSatang);
            }
            else if (entry.segment && entry.category === "adjustment_other") {
                grossRoomSatang += entry.amountSatang;
            }
        }
    }
    const byGroup = {
        accommodation: (0, exports.fromSatang)(byGroupSatang.accommodation),
        services: (0, exports.fromSatang)(byGroupSatang.services),
        other: (0, exports.fromSatang)(byGroupSatang.other),
        adjustments: (0, exports.fromSatang)(byGroupSatang.adjustments),
    };
    const byCategory = Object.fromEntries(Object.entries(byCategorySatang).map(([k, v]) => [k, (0, exports.fromSatang)(v)]));
    return {
        entries,
        totalRevenueSatang,
        totalRevenue: (0, exports.fromSatang)(totalRevenueSatang),
        collectedRevenueSatang,
        collectedRevenue: (0, exports.fromSatang)(collectedRevenueSatang),
        unpaidRevenueSatang,
        unpaidRevenue: (0, exports.fromSatang)(unpaidRevenueSatang),
        accommodationRevenueSatang,
        accommodationRevenue: (0, exports.fromSatang)(accommodationRevenueSatang),
        byGroupSatang,
        byGroup,
        byCategorySatang,
        byCategory,
        paymentAmountsSatang,
        paymentAmounts: satangPaymentsToBaht(paymentAmountsSatang),
        grossStayCharges: (0, exports.fromSatang)(totalRevenueSatang + reductionsSatang),
        grossRoomCharges: (0, exports.fromSatang)(grossRoomSatang),
        grossServiceRevenue: (0, exports.fromSatang)(grossServiceSatang),
        reductions: (0, exports.fromSatang)(reductionsSatang),
    };
};
exports.summarizeCanonicalRevenue = summarizeCanonicalRevenue;
//# sourceMappingURL=canonicalRevenue.js.map