import assert from "node:assert/strict";
import test from "node:test";
import {
  fromSatang,
  summarizeCanonicalRevenue,
  toSatang,
} from "../src/helpers/canonicalRevenue";
import { summarizeExpectedStayRevenue } from "../src/helpers/expectedStayRevenueHelpers";
import { buildBookingExportRows } from "../src/helpers/bookingExportRows";
import { parseExportFilters } from "../src/helpers/exportFilters";
import { buildRangeAnalytics } from "../src/services/analytics";
import { businessMonthBounds } from "../src/helpers/businessDateHelpers";
import type { booking, commercialSegment, transcation } from "../src/models/booking";

const novBounds = businessMonthBounds("2026-11")!;
const decBounds = businessMonthBounds("2026-12")!;

const makeBooking = (
  bookingId: string,
  overrides: Partial<booking> & {
    checkIn: Date;
    checkOut: Date;
    amount?: number;
    paymentMethod?: transcation["paymentMethod"];
    extraTransactions?: transcation[];
    segments?: commercialSegment[];
  },
): booking => {
  const {
    amount = 1000,
    paymentMethod = "OTA",
    extraTransactions = [],
    segments,
    ...rest
  } = overrides;
  const chargeId = `${bookingId}-rc`;
  const segId = `${bookingId}-seg`;
  const createdAt = overrides.checkIn;
  const roomCharge: transcation = {
    _id: chargeId,
    type: "roomCharge",
    paymentMethod,
    amount,
    platformId: rest.platformId || "BOOK",
    commercialSegmentId: segId,
    createdAt,
  };
  return {
    bookingId,
    name: `Guest ${bookingId}`,
    platformId: rest.platformId || "BOOK",
    staffUsername: "staff",
    status: "checkedOut",
    voided: false,
    roomStays: [
      {
        roomIds: ["Siesta 1"],
        from: overrides.checkIn,
        to: overrides.checkOut,
      },
    ],
    commercialSegments:
      segments ||
      [
        {
          _id: segId,
          kind: "original",
          from: overrides.checkIn,
          to: overrides.checkOut,
          platformId: rest.platformId || "BOOK",
          amount,
          transactionId: chargeId,
          createdBy: "staff",
          createdAt,
        },
      ],
    transactions: [roomCharge, ...extraTransactions],
    ...rest,
  } as booking;
};

const makeStandalone = (
  saleId: string,
  transactions: transcation[],
): booking =>
  ({
    bookingId: saleId,
    saleId,
    sourceType: "standaloneSale",
    name: `Walk-in ${saleId}`,
    platformId: "WALK",
    staffUsername: "staff",
    status: "checkedOut",
    checkIn: new Date(0),
    checkOut: new Date(0),
    transactions,
  }) as unknown as booking;

test("cross-month stay is attributed 100% to check-in month without per-night splitting", () => {
  const stay = makeBooking("CROSS-MONTH", {
    checkIn: new Date("2026-11-29T14:00:00+07:00"),
    checkOut: new Date("2026-12-04T11:00:00+07:00"),
    amount: 2500.55,
  });

  const nov = summarizeCanonicalRevenue([stay], novBounds.start, novBounds.end);
  const dec = summarizeCanonicalRevenue([stay], decBounds.start, decBounds.end);

  assert.equal(nov.totalRevenue, 2500.55);
  assert.equal(nov.byCategory.accommodation_original, 2500.55);
  assert.equal(dec.totalRevenue, 0);
});

test("prior-month booking extension and services attribute to extension start and service sale dates", () => {
  const octCheckIn = new Date("2026-10-28T14:00:00+07:00");
  const extStart = new Date("2026-11-02T14:00:00+07:00");
  const extEnd = new Date("2026-11-05T11:00:00+07:00");
  const origTx: transcation = {
    _id: "orig-tx",
    type: "roomCharge",
    paymentMethod: "OTA",
    amount: 1200,
    commercialSegmentId: "orig-seg",
    createdAt: octCheckIn,
  };
  const extTx: transcation = {
    _id: "ext-tx",
    type: "roomCharge",
    paymentMethod: "Cash",
    amount: 900,
    sourceAction: "EXTEND_BOOKING",
    commercialSegmentId: "ext-seg",
    createdAt: new Date("2026-10-31T18:00:00+07:00"),
  };
  const serviceTx: transcation = {
    _id: "svc-tx",
    type: "slowBoat",
    paymentMethod: "Cash",
    amount: 350,
    createdAt: new Date("2026-11-03T09:00:00+07:00"),
  };
  const bookingRecord = makeBooking("OCT-STAY-NOV-EXT", {
    checkIn: octCheckIn,
    checkOut: extEnd,
    segments: [
      {
        _id: "orig-seg",
        kind: "original",
        from: octCheckIn,
        to: extStart,
        platformId: "BOOK",
        amount: 1200,
        transactionId: "orig-tx",
        createdBy: "staff",
        createdAt: octCheckIn,
      },
      {
        _id: "ext-seg",
        kind: "extension",
        from: extStart,
        to: extEnd,
        platformId: "WALK",
        amount: 900,
        transactionId: "ext-tx",
        createdBy: "staff",
        createdAt: new Date("2026-10-31T18:00:00+07:00"),
      },
    ],
    transactions: [origTx, extTx, serviceTx],
  });

  const nov = summarizeCanonicalRevenue([bookingRecord], novBounds.start, novBounds.end);
  assert.equal(nov.byCategory.accommodation_original, 0);
  assert.equal(nov.byCategory.accommodation_extension, 900);
  assert.equal(nov.byCategory.service_tour, 350);
  assert.equal(nov.totalRevenue, 1250);
});

test("no-show and cancellation entitlement handles paid, unpaid, partial refund, and penalty-free cases conservatively", () => {
  const nov10 = new Date("2026-11-10T14:00:00+07:00");
  const nov12 = new Date("2026-11-12T11:00:00+07:00");

  // 1. Paid OTA no-show -> recognized as no_show_fee on resolution date
  const paidNoShow = makeBooking("NS-PAID", {
    status: "noShow",
    checkIn: nov10,
    checkOut: nov12,
    amount: 640.5,
    paymentMethod: "OTA",
    resolution: {
      outcome: "no_show",
      roomReleaseStatus: "released",
      reasonCode: "no_show",
      note: "",
      finalStatus: "noShow",
      resolvedAt: new Date("2026-11-11T10:00:00+07:00"),
      resolvedByStaffUsername: "staff",
    },
  });

  // 2. Unpaid Hostelworld no-show -> 0 THB (never assume unpaid value was retained)
  const unpaidNoShow = makeBooking("NS-UNPAID", {
    status: "noShow",
    platformId: "HOST",
    checkIn: nov10,
    checkOut: nov12,
    amount: 900,
    paymentMethod: "Unpaid",
    resolution: {
      outcome: "no_show",
      roomReleaseStatus: "released",
      reasonCode: "no_show",
      note: "",
      finalStatus: "noShow",
      resolvedAt: new Date("2026-11-11T10:00:00+07:00"),
      resolvedByStaffUsername: "staff",
    },
  });

  // 3. Fully refunded cancellation -> 0 THB
  const fullRefundCancel = makeBooking("CXL-FULL-REFUND", {
    status: "cancelled",
    checkIn: nov10,
    checkOut: nov12,
    amount: 800,
    paymentMethod: "OTA",
    extraTransactions: [
      {
        _id: "cxl-ref-1",
        type: "cancellationRefund",
        paymentMethod: "OTA",
        direction: "out",
        amount: 800,
        createdAt: new Date("2026-11-05T10:00:00+07:00"),
      },
    ],
    cancellation: {
      cancellationType: "refundable",
      roomReleaseStatus: "released",
      refundAmount: 800,
      keptAmount: 0,
      cancelledAt: new Date("2026-11-05T10:00:00+07:00"),
      cancelledByStaffUsername: "staff",
    },
  });

  // 4. Penalty-free unpaid cancellation -> 0 THB
  const penaltyFreeCancel = makeBooking("CXL-FREE", {
    status: "cancelled",
    checkIn: nov10,
    checkOut: nov12,
    amount: 700,
    paymentMethod: "Unpaid",
    cancellation: {
      cancellationType: "no_payment_received",
      roomReleaseStatus: "released",
      refundAmount: 0,
      keptAmount: 0,
      cancelledAt: new Date("2026-11-06T10:00:00+07:00"),
      cancelledByStaffUsername: "staff",
    },
  });

  // 5. Partial refund cancellation (1000 paid, 400 refunded, 600 kept) -> 600 THB
  const partialRefundCancel = makeBooking("CXL-PARTIAL", {
    status: "cancelled",
    checkIn: nov10,
    checkOut: nov12,
    amount: 1000,
    paymentMethod: "Transfer",
    extraTransactions: [
      {
        _id: "cxl-ref-2",
        type: "cancellationRefund",
        paymentMethod: "Transfer",
        direction: "out",
        amount: 400,
        createdAt: new Date("2026-11-08T10:00:00+07:00"),
      },
    ],
    cancellation: {
      cancellationType: "refundable",
      roomReleaseStatus: "released",
      refundAmount: 400,
      keptAmount: 600,
      cancelledAt: new Date("2026-11-08T10:00:00+07:00"),
      cancelledByStaffUsername: "staff",
    },
  });

  // 6. Future Dec check-in cancelled in Nov (non-refundable 318 THB) -> recognized in Nov!
  const decCancelInNov = makeBooking("CXL-DEC-IN-NOV", {
    status: "cancelled",
    checkIn: new Date("2026-12-10T14:00:00+07:00"),
    checkOut: new Date("2026-12-12T11:00:00+07:00"),
    amount: 318,
    paymentMethod: "OTA",
    cancellation: {
      cancellationType: "non_refundable",
      roomReleaseStatus: "released",
      refundAmount: 0,
      keptAmount: 318,
      cancelledAt: new Date("2026-11-29T18:00:00+07:00"),
      cancelledByStaffUsername: "staff",
    },
  });

  // 7. Explicitly entitled unpaid cancellation fee (250 THB keptAmount, 0 paid) -> 250 THB unpaid revenue
  const unpaidEntitledCancel = makeBooking("CXL-UNPAID-FEE", {
    status: "cancelled",
    checkIn: nov10,
    checkOut: nov12,
    amount: 500,
    paymentMethod: "Unpaid",
    cancellation: {
      cancellationType: "non_refundable",
      roomReleaseStatus: "released",
      refundAmount: 0,
      keptAmount: 250,
      cancelledAt: new Date("2026-11-09T12:00:00+07:00"),
      cancelledByStaffUsername: "staff",
    },
  });

  const all = [
    paidNoShow,
    unpaidNoShow,
    fullRefundCancel,
    penaltyFreeCancel,
    partialRefundCancel,
    decCancelInNov,
    unpaidEntitledCancel,
  ];

  const nov = summarizeCanonicalRevenue(all, novBounds.start, novBounds.end);
  assert.equal(nov.byCategory.no_show_fee, 640.5);
  assert.equal(nov.byCategory.cancellation_fee, 1168); // 600 + 318 + 250
  assert.equal(nov.accommodationRevenue, 0); // Fees NEVER inflate accommodation ADR/RevPAB
  assert.equal(nov.totalRevenue, 1808.5);
  assert.equal(nov.collectedRevenue, 1558.5);
  assert.equal(nov.unpaidRevenue, 250);

  // Analytics ADR & RevPAB must remain 0 when only fees exist (0 accommodation revenue)
  const analytics = buildRangeAnalytics(
    all,
    [],
    { startDate: "2026-11-01", endDate: "2026-11-30", compare: "none" },
    new Date("2026-12-01T12:00:00+07:00"),
  );
  assert.equal(analytics.totalRevenue, 1808.5);
  assert.equal(analytics.stats.roomRevenue, 0);
  assert.equal(analytics.stats.adr, 0);
  assert.equal(analytics.stats.revpab, 0);
  assert.equal(analytics.stats.noShowFeeRevenue, 640.5);
  assert.equal(analytics.stats.cancellationFeeRevenue, 1168);
});

test("card surcharges, positive/negative cash rounding, standalone sales, deposits, and leap years reconcile to exact satang", () => {
  const feb2028 = businessMonthBounds("2028-02")!;
  const leapDay = new Date("2028-02-29T15:00:00+07:00");

  const stay = makeBooking("LEAP-STAY", {
    checkIn: leapDay,
    checkOut: new Date("2028-03-02T11:00:00+07:00"),
    amount: 333.33,
    paymentMethod: "Card",
    extraTransactions: [
      {
        _id: "cs-1",
        type: "cardSurcharge",
        paymentMethod: "Card",
        amount: 10.01,
        createdAt: leapDay,
      },
      {
        _id: "rnd-pos",
        type: "adjustment",
        paymentMethod: "Cash",
        direction: "in",
        reasonOfAdjustment: "rounding",
        amount: 0.67,
        createdAt: leapDay,
      },
      {
        _id: "rnd-neg",
        type: "adjustment",
        paymentMethod: "Cash",
        direction: "out",
        reasonOfAdjustment: "rounding",
        amount: 0.41,
        createdAt: leapDay,
      },
      {
        _id: "dep-1",
        type: "deposit",
        paymentMethod: "Cash",
        amount: 500,
        createdAt: leapDay,
      },
      {
        _id: "dep-ref-1",
        type: "depositRefund",
        paymentMethod: "Cash",
        direction: "out",
        amount: 500,
        createdAt: leapDay,
      },
    ],
  });

  const standalone = makeStandalone("SALE-LEAP", [
    {
      _id: "ss-1",
      type: "slowBoat",
      paymentMethod: "Card",
      amount: 350.1,
      createdAt: leapDay,
    },
    {
      _id: "ss-cs",
      type: "cardSurcharge",
      paymentMethod: "Card",
      amount: 10.5,
      createdAt: leapDay,
    },
  ]);

  const feb = summarizeCanonicalRevenue([stay, standalone], feb2028.start, feb2028.end);
  assert.equal(feb.byCategory.accommodation_original, 333.33);
  assert.equal(feb.byCategory.standalone_sale, 350.1);
  assert.equal(feb.byCategory.card_surcharge, 20.51); // 10.01 + 10.50
  assert.equal(feb.byCategory.adjustment_rounding, 0.26); // +0.67 - 0.41
  assert.equal(feb.totalRevenue, 704.2); // exact satang: 33333 + 35010 + 2051 + 26 = 70420
  assert.equal(feb.totalRevenueSatang, 70420);
});

test("off-by-one regression and full cross-surface parity (Nov 30 included identically across Analytics, Breakdown, Home, and Export)", () => {
  const nov01 = new Date("2026-11-01T14:00:00+07:00");
  const nov30 = new Date("2026-11-30T14:00:00+07:00");
  const dec02 = new Date("2026-12-02T11:00:00+07:00");
  const dec05 = new Date("2026-12-05T14:00:00+07:00");

  const records: booking[] = [
    makeBooking("NOV-01", {
      checkIn: nov01,
      checkOut: new Date("2026-11-03T11:00:00+07:00"),
      amount: 1234.56,
      paymentMethod: "OTA",
    }),
    // Critical Nov 30 check-in that the old inclusive-end FinancialBreakdown bug dropped!
    makeBooking("NOV-30-LAST-DAY", {
      checkIn: nov30,
      checkOut: dec02,
      amount: 14483.79,
      paymentMethod: "Card",
      extraTransactions: [
        {
          _id: "nov30-cs",
          type: "cardSurcharge",
          paymentMethod: "Card",
          amount: 434.51,
          createdAt: new Date("2026-11-30T22:30:00+07:00"),
        },
        {
          _id: "nov30-rnd",
          type: "adjustment",
          paymentMethod: "Cash",
          direction: "out",
          reasonOfAdjustment: "rounding",
          amount: 0.3,
          createdAt: new Date("2026-11-30T23:45:00+07:00"),
        },
      ],
    }),
    // Cancelled non-refundable fee in Nov
    makeBooking("NOV-CXL-FEE", {
      status: "cancelled",
      checkIn: new Date("2026-12-10T14:00:00+07:00"),
      checkOut: new Date("2026-12-12T11:00:00+07:00"),
      amount: 318,
      paymentMethod: "OTA",
      cancellation: {
        cancellationType: "non_refundable",
        roomReleaseStatus: "released",
        refundAmount: 0,
        keptAmount: 318,
        cancelledAt: new Date("2026-11-30T20:00:00+07:00"),
        cancelledByStaffUsername: "staff",
      },
    }),
    // Future Dec reservation (prepaid) -> must be excluded from Nov historical and isolated as On-the-Books in Dec
    makeBooking("DEC-FUTURE-PREPAID", {
      status: "booked",
      checkIn: dec05,
      checkOut: new Date("2026-12-08T11:00:00+07:00"),
      amount: 2000,
      paymentMethod: "OTA",
    }),
    // Standalone sale on Nov 30
    makeStandalone("SALE-NOV30", [
      {
        _id: "sale-nov30-tx",
        type: "slowBoat",
        paymentMethod: "Cash",
        amount: 350,
        createdAt: new Date("2026-11-30T16:00:00+07:00"),
      },
    ]),
  ];

  // 1. Analytics (inclusive 2026-11-01..2026-11-30)
  const analytics = buildRangeAnalytics(
    records,
    [],
    { startDate: "2026-11-01", endDate: "2026-11-30", compare: "none" },
    new Date("2026-12-01T12:00:00+07:00"),
  );

  // 2. Financial Breakdown & Home (exclusive [2026-11-01, 2026-12-01))
  const breakdownSummary = summarizeExpectedStayRevenue(
    records,
    novBounds.start,
    novBounds.end,
  );

  // 3. Default Booking Export (exclusive [2026-11-01, 2026-12-01))
  const defaultFilters = parseExportFilters({ filterVersion: "2" });
  const exportRows = buildBookingExportRows(records, novBounds, defaultFilters);
  const exportTotalSatang = exportRows.reduce((sum, row) => sum + toSatang(row.amount), 0);

  // Exact satang check: 1234.56 + 14483.79 + 434.51 - 0.30 + 318.00 + 350.00 = 16820.56
  const expectedTotal = 16820.56;
  assert.equal(analytics.totalRevenue, expectedTotal);
  assert.equal(breakdownSummary.expectedStayRevenue, expectedTotal);
  assert.equal(breakdownSummary.canonical.totalRevenue, expectedTotal);
  assert.equal(fromSatang(exportTotalSatang), expectedTotal);

  // Internal Analytics consistency (daily trend, revenue groups, payment methods all match to exact satang)
  const dailySum = fromSatang(
    analytics.dailyTrend.reduce((sum, day) => sum + toSatang(day.revenue), 0),
  );
  const groupSum = fromSatang(
    analytics.revenueGroups.reduce((sum, g) => sum + toSatang(g.amount), 0),
  );
  const paymentSum = fromSatang(
    analytics.paymentMethods.reduce((sum, pm) => sum + toSatang(pm.amount), 0),
  );
  assert.equal(dailySum, expectedTotal);
  assert.equal(groupSum, expectedTotal);
  assert.equal(paymentSum, expectedTotal);

  // Nov 30 specifically present in dailyTrend and export rows
  const nov30Point = analytics.dailyTrend.find((d) => d.date === "2026-11-30");
  assert(nov30Point);
  assert.equal(nov30Point.revenue, 15586); // 14483.79 + 434.51 - 0.30 + 318 + 350 = 15586.00
  assert(exportRows.some((r) => r.revenueDateKey === "2026-11-30" && r.channelBookingId === "NOV-30-LAST-DAY"));

  // Future Dec reservation is excluded from Nov historical, and included in unified full-month Dec range
  const decAnalytics = buildRangeAnalytics(
    records,
    [],
    { startDate: "2026-12-01", endDate: "2026-12-31", compare: "none" },
    new Date("2026-12-01T12:00:00+07:00"),
  );
  assert.equal(decAnalytics.period.isCurrentMonth, true);
  assert.equal(decAnalytics.totalRevenue, 2000);
  assert.equal(decAnalytics.onTheBooks, null);
});
