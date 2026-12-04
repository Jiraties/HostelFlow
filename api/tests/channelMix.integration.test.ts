import assert from "node:assert/strict";
import { before, beforeEach, after, test } from "node:test";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import Booking, { type PlatformId, type Status } from "../src/models/booking";
import StandaloneSale from "../src/models/standaloneSale";
import { getAdminDashboardStats } from "../src/controller/booking";

let database: MongoMemoryServer;
const date = (day: string) => new Date(`${day}T00:00:00+07:00`);
before(async () => {
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri(), { dbName: "synthetic_channel_mix" });
});
beforeEach(async () => { await Promise.all([Booking.deleteMany({}), StandaloneSale.deleteMany({})]); });
after(async () => { await mongoose.disconnect(); if (database) await database.stop(); });

const createSyntheticBooking = async (bookingId: string, segments: { from: string; to: string; platformId: PlatformId }[], status: Status = "booked") => {
  const ids = segments.map(() => new mongoose.Types.ObjectId());
  return Booking.create({
    name: "Synthetic channel-mix test guest", bookingId, platformId: segments[0].platformId,
    checkIn: date(segments[0].from), checkOut: date(segments[segments.length - 1].to), status,
    roomStays: [{ roomIds: ["Siesta 1", "Siesta 2"], from: date(segments[0].from), to: date(segments[segments.length - 1].to) }],
    transactions: segments.map((segment, index) => ({ _id: String(ids[index]), type: "roomCharge", paymentMethod: "OTA", amount: 100, createdAt: date(segment.from) })),
    commercialSegments: segments.map((segment, index) => ({ ...segment, from: date(segment.from), to: date(segment.to), kind: index ? "extension" : "original", transactionId: String(ids[index]), amount: 100, createdBy: "synthetic-staff", createdAt: date(segment.from) })),
  });
};

const dashboard = async (admin = true) => {
  const res = { statusCode: 200, body: undefined as any, status(code: number) { this.statusCode = code; return this; }, json(body: unknown) { this.body = body; return this; } };
  await getAdminDashboardStats({ user: { username: "synthetic-admin", admin }, query: { month: "2026-09" } } as any, res as any);
  return res;
};

test("overlapping original and extension segments use their own total when no booking starts that month", async () => {
  await createSyntheticBooking("SYNTHETIC-OVERLAP", [{ from: "2026-08-30", to: "2026-09-15", platformId: "BOOK" }, { from: "2026-09-15", to: "2026-10-02", platformId: "HOST" }]);
  const result = await dashboard();
  assert.equal(result.statusCode, 200, JSON.stringify(result.body));
  assert.equal(result.body.monthBookings, 0);
  assert.equal(result.body.channelMixUnit, "commercialSegment");
  assert.equal(result.body.channelMixTotal, 2);
  assert.deepEqual(result.body.channelMix.map(({ platformId, count, percentage }: any) => ({ platformId, count, percentage })), [{ platformId: "BOOK", count: 1, percentage: 50 }, { platformId: "HOST", count: 1, percentage: 50 }]);
});

test("counts stay segments once regardless of room count, keeps the booking KPI, and preserves all-status inclusion", async () => {
  await createSyntheticBooking("SYNTHETIC-EXTENSION", [{ from: "2026-09-01", to: "2026-09-04", platformId: "BOOK" }, { from: "2026-09-04", to: "2026-09-06", platformId: "HOST" }]);
  await createSyntheticBooking("SYNTHETIC-CANCELLED", [{ from: "2026-09-10", to: "2026-09-12", platformId: "HOST" }], "cancelled");
  const { body } = await dashboard();
  assert.equal(body.monthBookings, 2);
  assert.equal(body.channelMixTotal, 3);
  assert.equal(body.channelMix.find((channel: any) => channel.platformId === "HOST").percentage, 66.67);
  assert.equal(body.channelMix.find((channel: any) => channel.platformId === "BOOK").percentage, 33.33);
  assert.equal(body.channelMix.reduce((sum: number, channel: any) => sum + channel.count, 0), body.channelMixTotal);
});

test("half-open month boundaries and empty months yield an empty mix without NaN", async () => {
  await createSyntheticBooking("SYNTHETIC-BEFORE", [{ from: "2026-08-30", to: "2026-09-01", platformId: "BOOK" }]);
  await createSyntheticBooking("SYNTHETIC-AFTER", [{ from: "2026-10-01", to: "2026-10-02", platformId: "HOST" }]);
  const { body } = await dashboard();
  assert.equal(body.channelMixTotal, 0);
  assert.deepEqual(body.channelMix, []);
  assert.equal((await dashboard(false)).statusCode, 403);
});

test("dashboard projections preserve corrected financial totals and standalone sales", async () => {
  const record = await createSyntheticBooking("SYNTHETIC-CORRECTED", [{ from: "2026-09-01", to: "2026-09-03", platformId: "BOOK" }]);
  await Booking.collection.updateOne({ _id: record._id }, { $set: { transactionCorrections: [{
    targetTransactionId: String(record.transactions[0]._id),
    before: { type: "roomCharge", paymentMethod: "OTA", amount: 100 },
    after: { type: "roomCharge", paymentMethod: "OTA", amount: 80 },
    correctionType: "recorded_mistake", reasonCode: "incorrect_amount", note: "Synthetic correction",
    correctedBy: "synthetic-admin", correctedAt: date("2026-09-02"), financialChange: true,
  }] } });
  await StandaloneSale.create({ saleId: "SYNTHETIC-SALE", createdBy: "synthetic-admin", transactions: [{ type: "towel", paymentMethod: "Cash", amount: 50, createdAt: date("2026-09-02") }] });
  const { statusCode, body } = await dashboard();
  assert.equal(statusCode, 200);
  assert.equal(body.monthBookings, 1);
  assert.equal(body.monthlyGrossRevenue, 130);
  assert.equal(body.monthlyCollectedRevenue, 130);
  assert.equal(body.financialSummary.revenue, 130);
  assert.equal(body.channelMix[0].revenue, 80);
  assert.equal(body.occupancyRate, 4 / (52 * 30));
});

test("dashboard daily revenue and collections reconcile to their canonical month totals", async () => {
  const record = await createSyntheticBooking("SYNTHETIC-RETAINED-FEE", [
    { from: "2026-10-03", to: "2026-10-04", platformId: "BOOK" },
  ], "cancelled");
  await Booking.collection.updateOne({ _id: record._id }, { $set: { cancellation: {
    cancellationType: "non_refundable", keptAmount: 45.25,
    cancelledAt: new Date("2026-09-30T23:59:59+07:00"),
  } } });
  await StandaloneSale.create({
    saleId: "SYNTHETIC-DAILY-SALE", createdBy: "synthetic-admin",
    transactions: [
      { type: "towel", paymentMethod: "Card", amount: 80.01, createdAt: date("2026-09-02") },
      { type: "cardSurcharge", paymentMethod: "Card", amount: 2.4, createdAt: date("2026-09-02") },
      { type: "adjustment", paymentMethod: "Cash", direction: "out", reasonOfAdjustment: "rounding", amount: 0.01, createdAt: date("2026-09-02") },
    ],
  });

  const { statusCode, body } = await dashboard();
  assert.equal(statusCode, 200);
  assert.equal(body.monthlyGrossRevenue, 127.65);
  assert.equal(body.monthlyCollectedRevenue, 127.65);
  const series = body.esrSeries as { date: string; grossRevenue: number; collectedRevenue: number }[];
  assert.deepEqual(series.filter((day) => day.grossRevenue !== 0), [
    { date: "2026-09-02", grossRevenue: 82.4, collectedRevenue: 82.4 },
    { date: "2026-09-30", grossRevenue: 45.25, collectedRevenue: 45.25 },
  ]);
  assert.equal(series.reduce((sum, day) => sum + Math.round(day.grossRevenue * 100), 0), 12765);
  assert.equal(series.reduce((sum, day) => sum + Math.round(day.collectedRevenue * 100), 0), 12765);
});

test("the monthly transaction lookup has a usable date index", async () => {
  await Booking.createIndexes();
  const plan = await Booking.collection.find({ "transactions.createdAt": { $gte: date("2026-09-01"), $lt: date("2026-10-01") } }, { hint: "booking_transaction_dates" })
    .explain("executionStats");
  assert.equal(plan.executionStats.totalDocsExamined, 0);
  assert.match(JSON.stringify(plan.queryPlanner.winningPlan), /booking_transaction_dates/);
});
