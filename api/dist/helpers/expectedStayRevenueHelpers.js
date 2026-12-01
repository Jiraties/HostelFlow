"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.expectedStayRevenueBookingQuery = exports.summarizeExpectedStayRevenue = exports.buildExpectedStayRevenueServiceEntries = exports.buildExpectedStayRevenueEntries = exports.canonicalRevenueStandaloneSaleQuery = exports.canonicalRevenueBookingQuery = exports.EXPECTED_STAY_REVENUE_SERVICE_TYPES = void 0;
const canonicalRevenue_1 = require("./canonicalRevenue");
Object.defineProperty(exports, "canonicalRevenueBookingQuery", { enumerable: true, get: function () { return canonicalRevenue_1.canonicalRevenueBookingQuery; } });
Object.defineProperty(exports, "canonicalRevenueStandaloneSaleQuery", { enumerable: true, get: function () { return canonicalRevenue_1.canonicalRevenueStandaloneSaleQuery; } });
exports.EXPECTED_STAY_REVENUE_SERVICE_TYPES = [
    ...canonicalRevenue_1.CANONICAL_SERVICE_TYPES,
];
const projectAccommodationEntries = (canonicalEntries) => {
    const adjBySegKey = new Map();
    const redBySegKey = new Map();
    for (const entry of canonicalEntries) {
        if (entry.group !== "adjustments" || !entry.segment || !entry.transaction)
            continue;
        const key = `${entry.bookingId}:${entry.segment.transactionId}`;
        if (entry.amountSatang < 0) {
            const list = redBySegKey.get(key) ?? [];
            list.push({ transaction: entry.transaction, amount: (0, canonicalRevenue_1.fromSatang)(Math.abs(entry.amountSatang)) });
            redBySegKey.set(key, list);
        }
        else if (entry.category === "adjustment_other") {
            const list = adjBySegKey.get(key) ?? [];
            list.push({ transaction: entry.transaction, amount: entry.amount });
            adjBySegKey.set(key, list);
        }
    }
    return canonicalEntries
        .filter((entry) => entry.group === "accommodation" && entry.segment && entry.transaction)
        .map((entry) => {
        const segment = entry.segment;
        const key = `${entry.bookingId}:${segment.transactionId}`;
        const chargeAdjustments = adjBySegKey.get(key) ?? [];
        const reductions = redBySegKey.get(key) ?? [];
        const adjSatang = chargeAdjustments.reduce((sum, item) => sum + Math.round(item.amount * 100), 0);
        const redSatang = reductions.reduce((sum, item) => sum + Math.round(item.amount * 100), 0);
        const grossSatang = entry.amountSatang + adjSatang;
        const netSatang = grossSatang - redSatang;
        return {
            booking: entry.booking,
            segment,
            roomCharge: entry.transaction,
            start: entry.revenueDate,
            chargeAdjustments,
            grossRevenue: (0, canonicalRevenue_1.fromSatang)(grossSatang),
            reductions,
            reductionTotal: (0, canonicalRevenue_1.fromSatang)(redSatang),
            expectedRevenue: (0, canonicalRevenue_1.fromSatang)(netSatang),
            collectedRevenue: entry.collected,
            unpaidRevenue: entry.unpaid,
            paymentAmounts: entry.paymentAmounts,
        };
    });
};
const projectServiceEntries = (canonicalEntries) => canonicalEntries
    .filter((entry) => entry.group === "services" && entry.transaction)
    .map((entry) => ({
    booking: entry.booking,
    transaction: entry.transaction,
    start: entry.revenueDate,
    grossRevenue: entry.amount,
    expectedRevenue: entry.amount,
    collectedRevenue: entry.collected,
    unpaidRevenue: entry.unpaid,
    paymentAmounts: entry.paymentAmounts,
}));
const buildExpectedStayRevenueEntries = (records, start, end) => {
    const canonical = (0, canonicalRevenue_1.summarizeCanonicalRevenue)(records, start, end);
    return projectAccommodationEntries(canonical.entries);
};
exports.buildExpectedStayRevenueEntries = buildExpectedStayRevenueEntries;
const buildExpectedStayRevenueServiceEntries = (records, start, end) => {
    const canonical = (0, canonicalRevenue_1.summarizeCanonicalRevenue)(records, start, end);
    return projectServiceEntries(canonical.entries);
};
exports.buildExpectedStayRevenueServiceEntries = buildExpectedStayRevenueServiceEntries;
const summarizeExpectedStayRevenue = (records, start, end) => {
    const canonical = (0, canonicalRevenue_1.summarizeCanonicalRevenue)(records, start, end);
    const entries = projectAccommodationEntries(canonical.entries);
    const serviceEntries = projectServiceEntries(canonical.entries);
    return {
        entries,
        serviceEntries,
        canonical,
        grossStayCharges: canonical.grossStayCharges,
        grossRoomCharges: canonical.grossRoomCharges,
        grossServiceRevenue: canonical.grossServiceRevenue,
        reductions: canonical.reductions,
        expectedStayRevenue: canonical.totalRevenue,
        collectedRevenue: canonical.collectedRevenue,
        unpaidRevenue: canonical.unpaidRevenue,
    };
};
exports.summarizeExpectedStayRevenue = summarizeExpectedStayRevenue;
const expectedStayRevenueBookingQuery = (start, end) => (0, canonicalRevenue_1.canonicalRevenueBookingQuery)(start, end);
exports.expectedStayRevenueBookingQuery = expectedStayRevenueBookingQuery;
//# sourceMappingURL=expectedStayRevenueHelpers.js.map