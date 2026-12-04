import type {
  booking,
  commercialSegment,
  PaymentMethod,
  transcation,
  TransactionType,
} from "../models/booking";
import {
  CANONICAL_SERVICE_TYPES,
  canonicalRevenueBookingQuery,
  canonicalRevenueStandaloneSaleQuery,
  fromSatang,
  summarizeCanonicalRevenue,
  type CanonicalRevenueEntry,
  type CanonicalRevenueSummary,
} from "./canonicalRevenue";

export const EXPECTED_STAY_REVENUE_SERVICE_TYPES: TransactionType[] = [
  ...CANONICAL_SERVICE_TYPES,
];

export { canonicalRevenueBookingQuery, canonicalRevenueStandaloneSaleQuery };

export type ExpectedStayRevenueReduction = {
  transaction: transcation;
  amount: number;
};

export type ExpectedStayRevenueChargeAdjustment = {
  transaction: transcation;
  amount: number;
};

export type ExpectedStayRevenueEntry = {
  booking: booking;
  segment: commercialSegment;
  roomCharge: transcation;
  start: Date;
  chargeAdjustments: ExpectedStayRevenueChargeAdjustment[];
  grossRevenue: number;
  reductions: ExpectedStayRevenueReduction[];
  reductionTotal: number;
  expectedRevenue: number;
  collectedRevenue: number;
  unpaidRevenue: number;
  paymentAmounts: Record<PaymentMethod, number>;
};

export type ExpectedStayRevenueServiceEntry = {
  booking: booking;
  transaction: transcation;
  start: Date;
  grossRevenue: number;
  expectedRevenue: number;
  collectedRevenue: number;
  unpaidRevenue: number;
  paymentAmounts: Record<PaymentMethod, number>;
};

export type ExpectedStayRevenueSummary = {
  entries: ExpectedStayRevenueEntry[];
  serviceEntries: ExpectedStayRevenueServiceEntry[];
  /** Full canonical revenue summary (single source of truth). */
  canonical: CanonicalRevenueSummary;
  grossStayCharges: number;
  grossRoomCharges: number;
  grossServiceRevenue: number;
  reductions: number;
  expectedStayRevenue: number;
  collectedRevenue: number;
  unpaidRevenue: number;
};

const projectAccommodationEntries = (
  canonicalEntries: CanonicalRevenueEntry[],
): ExpectedStayRevenueEntry[] => {
  const adjBySegKey = new Map<string, ExpectedStayRevenueChargeAdjustment[]>();
  const redBySegKey = new Map<string, ExpectedStayRevenueReduction[]>();

  for (const entry of canonicalEntries) {
    if (entry.group !== "adjustments" || !entry.segment || !entry.transaction) continue;
    const key = `${entry.bookingId}:${entry.segment.transactionId}`;
    if (entry.amountSatang < 0) {
      const list = redBySegKey.get(key) ?? [];
      list.push({ transaction: entry.transaction, amount: fromSatang(Math.abs(entry.amountSatang)) });
      redBySegKey.set(key, list);
    } else if (entry.category === "adjustment_other") {
      const list = adjBySegKey.get(key) ?? [];
      list.push({ transaction: entry.transaction, amount: entry.amount });
      adjBySegKey.set(key, list);
    }
  }

  return canonicalEntries
    .filter((entry) => entry.group === "accommodation" && entry.segment && entry.transaction)
    .map((entry) => {
      const segment = entry.segment!;
      const key = `${entry.bookingId}:${segment.transactionId}`;
      const chargeAdjustments = adjBySegKey.get(key) ?? [];
      const reductions = redBySegKey.get(key) ?? [];
      const adjSatang = chargeAdjustments.reduce(
        (sum, item) => sum + Math.round(item.amount * 100),
        0,
      );
      const redSatang = reductions.reduce(
        (sum, item) => sum + Math.round(item.amount * 100),
        0,
      );
      const grossSatang = entry.amountSatang + adjSatang;
      const netSatang = grossSatang - redSatang;

      return {
        booking: entry.booking,
        segment,
        roomCharge: entry.transaction!,
        start: entry.revenueDate,
        chargeAdjustments,
        grossRevenue: fromSatang(grossSatang),
        reductions,
        reductionTotal: fromSatang(redSatang),
        expectedRevenue: fromSatang(netSatang),
        collectedRevenue: entry.collected,
        unpaidRevenue: entry.unpaid,
        paymentAmounts: entry.paymentAmounts,
      };
    });
};

const projectServiceEntries = (
  canonicalEntries: CanonicalRevenueEntry[],
): ExpectedStayRevenueServiceEntry[] =>
  canonicalEntries
    .filter((entry) => entry.group === "services" && entry.transaction)
    .map((entry) => ({
      booking: entry.booking,
      transaction: entry.transaction!,
      start: entry.revenueDate,
      grossRevenue: entry.amount,
      expectedRevenue: entry.amount,
      collectedRevenue: entry.collected,
      unpaidRevenue: entry.unpaid,
      paymentAmounts: entry.paymentAmounts,
    }));

export const buildExpectedStayRevenueEntries = (
  records: booking[],
  start: Date,
  end: Date,
): ExpectedStayRevenueEntry[] => {
  const canonical = summarizeCanonicalRevenue(records, start, end);
  return projectAccommodationEntries(canonical.entries);
};

export const buildExpectedStayRevenueServiceEntries = (
  records: booking[],
  start: Date,
  end: Date,
): ExpectedStayRevenueServiceEntry[] => {
  const canonical = summarizeCanonicalRevenue(records, start, end);
  return projectServiceEntries(canonical.entries);
};

export const summarizeExpectedStayRevenue = (
  records: booking[],
  start: Date,
  end: Date,
): ExpectedStayRevenueSummary => {
  const canonical = summarizeCanonicalRevenue(records, start, end);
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

export const expectedStayRevenueBookingQuery = (start: Date, end: Date) =>
  canonicalRevenueBookingQuery(start, end);
