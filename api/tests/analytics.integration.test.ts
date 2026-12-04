import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { Server } from "node:http";
import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { MongoMemoryServer } from "mongodb-memory-server";
import Booking from "../src/models/booking";
import StandaloneSale from "../src/models/standaloneSale";
import RoomBlock from "../src/models/roomBlock";
import User from "../src/models/user";
import { businessDateKey, businessMonthDateRange, shiftBusinessDateKey, shiftBusinessMonth } from "../src/helpers/businessDateHelpers";
import { syntheticAnalyticsBooking, syntheticDate as date } from "./fixtures/analyticsFixtures";

let database: MongoMemoryServer;
let server: Server;
let url: string;
let adminCookie: string;
let staffCookie: string;

before(async () => {
  process.env.NODE_ENV = "test";
  process.env.JWT_SECRET = randomBytes(32).toString("hex");
  process.env.CRYPTO_SECRET = randomBytes(32).toString("hex");
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri(), { dbName: "synthetic_analytics_tests" });
  const { createApp } = require("../src/app");
  server = createApp({ NODE_ENV: "test" }).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const makeCookie = async (admin: boolean) => {
    const user = await User.create({ username: `synthetic-analytics-${admin ? "admin" : "staff"}`, name: "Synthetic analytics test user", admin, active: true, currentSessionId: "synthetic-analytics-test-session" });
    const token = jwt.sign({ userId: String(user._id), sessionId: user.currentSessionId }, process.env.JWT_SECRET!, { expiresIn: "1h" });
    return `token=${token}`;
  };
  adminCookie = await makeCookie(true);
  staffCookie = await makeCookie(false);
});

beforeEach(async () => {
  await Promise.all([Booking.deleteMany({}), StandaloneSale.deleteMany({}), RoomBlock.deleteMany({})]);
});

after(async () => {
  if (server) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  await mongoose.disconnect();
  if (database) await database.stop();
});

const get = (path: string, cookie = adminCookie) => fetch(`${url}${path}`, { headers: cookie ? { Cookie: cookie } : {} });

test("analytics is available to admins across environments without preview env flags", async () => {
  const originalEnvironment = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = "production";
    assert.equal((await get("/bookings/analytics?month=2026-09")).status, 200);
    assert.equal((await get("/bookings/analytics?month=2026-09", staffCookie)).status, 403);
  } finally {
    process.env.NODE_ENV = originalEnvironment;
  }
});

test("analytics is authenticated and follows existing administrator financial visibility", async () => {
  assert.equal((await get("/bookings/analytics?month=2026-09", "")).status, 401);
  assert.equal((await get("/bookings/analytics?month=2026-09", staffCookie)).status, 403);
  const response = await get("/bookings/analytics?month=2026-09");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal((await response.json() as any).stats.stayRevenue, 0);
});

test("malformed, repeated, and unsupported edge months fail before database calculations", async () => {
  for (const query of ["month=2026-13", "month=2026-09&month=2026-10", "month=2026-9", "month=1900-01", "month=9998-12"]) {
    assert.equal((await get(`/bookings/analytics?${query}`)).status, 400);
  }
  assert.equal((await get("/bookings/analytics")).status, 200);
});

test("database analytics, chart and revenue drilldown reconcile including standalone services", async () => {
  const record = syntheticAnalyticsBooking();
  record.transactions.push({ _id: "synthetic-refund", type: "roomRefund", paymentMethod: "Unpaid", amount: 100, createdAt: date("2026-10-01") });
  await Booking.collection.insertOne(record as any);
  await StandaloneSale.collection.insertOne({ saleId: "SYNTHETIC-ANALYTICS-SALE", transactions: [{ _id: "synthetic-sale-service", type: "laundry", paymentMethod: "Cash", amount: 60, createdAt: date("2026-09-08") }, { _id: "synthetic-sale-deposit", type: "deposit", paymentMethod: "Cash", amount: 1000, createdAt: date("2026-09-08") }] });
  const response = await get("/bookings/analytics?month=2026-09");
  assert.equal(response.status, 200);
  const analytics = await response.json() as any;
  assert.equal(analytics.stats.stayRevenue, 860);
  assert.equal(analytics.stats.outstandingBalance, 800);
  assert.equal(analytics.dailyTrend[7].revenue, 60);
  assert.equal(analytics.revenueGroups.reduce((sum: number, group: any) => sum + group.amount, 0), 860);
  const drilldown = await get("/finance/expected-stay-revenue-breakdown?startDate=2026-09-01&endDate=2026-09-30");
  assert.equal(drilldown.status, 200);
  const detail = await drilldown.json() as any;
  assert.equal(detail.totals.expectedStayRevenue, analytics.stats.stayRevenue);
  assert.equal(detail.totals.unpaidRevenue, analytics.stats.outstandingBalance);
  const json = JSON.stringify(analytics);
  for (const excluded of [record.name, record.bookingId, record.staffUsername, "synthetic-charge", "transactions", "passport"]) assert.equal(json.includes(excluded), false);
});

test("the canonical adjustment group reconciles to its positive and negative details", async () => {
  const record = syntheticAnalyticsBooking();
  record.transactions.push(
    { _id: "synthetic-refund", type: "roomRefund", paymentMethod: "Unpaid", amount: 100, createdAt: date("2026-10-01") },
    { _id: "synthetic-rounding", type: "adjustment", reasonOfAdjustment: "rounding", paymentMethod: "Cash", amount: 0.29, createdAt: date("2026-09-30") },
    { _id: "synthetic-surcharge", type: "cardSurcharge", paymentMethod: "Card", amount: 1.25, createdAt: date("2026-09-30") },
  );
  await Booking.collection.insertOne(record as any);

  const [analyticsResponse, detailResponse] = await Promise.all([
    get("/bookings/analytics?month=2026-09"),
    get("/finance/expected-stay-revenue-breakdown?startDate=2026-09-01&endDate=2026-10-01"),
  ]);
  assert.equal(analyticsResponse.status, 200);
  assert.equal(detailResponse.status, 200);
  const analytics = await analyticsResponse.json() as any;
  const detail = await detailResponse.json() as any;
  const adjustmentCategories = (categories: { canonicalGroup?: string; type: string; total: number }[]) =>
    categories.filter((category) => category.canonicalGroup === "adjustments").map(({ type, total }) => ({ type, total }));
  const positive = adjustmentCategories(detail.categories);
  const negative = adjustmentCategories(detail.reductions);

  assert.deepEqual(positive, [{ type: "adjustment", total: 0.29 }]);
  assert.deepEqual(negative, [{ type: "roomRefund", total: 100 }]);
  assert.equal(detail.totals.adjustmentsRevenue, -99.71);
  assert.equal(analytics.revenueGroups.find((group: { groupKey: string }) => group.groupKey === "adjustment")?.amount, -99.71);
});

test("queries exclude historical house use and include full 90-day forward reservations", async () => {
  await RoomBlock.collection.insertMany([
    { roomIds: ["Balcony"], from: date("2026-09-01"), to: date("2026-09-10"), reason: "Synthetic house use", reasonType: "house_use", releasedAt: new Date("2026-09-03T18:00:00Z") },
    { roomIds: ["Window"], from: date("2026-09-01"), to: date("2026-09-30"), reason: "Synthetic maintenance", reasonType: "maintenance" },
  ]);
  const future = syntheticAnalyticsBooking({ bookingId: "SYNTHETIC-FUTURE-ANALYTICS", checkIn: date("2026-12-28"), checkOut: date("2026-12-30"), roomStays: [{ from: date("2026-12-28"), to: date("2026-12-30"), roomIds: ["Siesta 1"] }] });
  future.commercialSegments[0].from = future.checkIn;
  future.commercialSegments[0].to = future.checkOut;
  await Booking.collection.insertOne(future as any);
  const response = await get("/bookings/analytics?month=2026-09");
  const body = await response.json() as any;
  assert.equal(body.stats.stayRevenue, 0);
  assert.equal(body.dailyTrend[2].occupancy, 0);
  assert.equal(body.dailyTrend[3].occupancy, 0);
  assert.equal(body.outlook[3].occupancy, 0.04); // Both 28 and 29 December included; 30 December excluded.
});

test("previous-month comparisons and month switching come from database records", async () => {
  const previous = syntheticAnalyticsBooking({ bookingId: "SYNTHETIC-PREVIOUS-ANALYTICS", checkIn: date("2026-08-02"), checkOut: date("2026-08-04"), roomStays: [{ from: date("2026-08-02"), to: date("2026-08-04"), roomIds: ["Siesta 1"] }] });
  previous.commercialSegments[0].from = previous.checkIn;
  previous.commercialSegments[0].to = previous.checkOut;
  previous.transactions[0].amount = 450;
  await Booking.collection.insertMany([previous, syntheticAnalyticsBooking()] as any[]);
  const september = await (await get("/bookings/analytics?month=2026-09")).json() as any;
  const august = await (await get("/bookings/analytics?month=2026-08")).json() as any;
  assert.equal(september.stats.stayRevenue, 900);
  assert.equal(september.stats.changes.stayRevenue, 100);
  assert.equal(august.stats.stayRevenue, 450);
  assert.equal(august.dailyTrend.length, 31);
  assert.equal(september.dailyTrend.length, 30);
});

test("open-month summary reads the full comparison month and matches its finance drilldown", async () => {
  const today = businessDateKey(new Date());
  const month = today.slice(0, 7);
  const priorMonth = shiftBusinessMonth(month, -1);
  const priorDay = businessMonthDateRange(priorMonth)!.endDate;
  const priorCheckout = shiftBusinessDateKey(priorDay, 1);
  const checkout = shiftBusinessDateKey(today, 1);
  const current = syntheticAnalyticsBooking({
    bookingId: "SYNTHETIC-OPEN-MONTH-BOOKING",
    checkIn: date(today),
    checkOut: date(checkout),
    roomStays: [{ from: date(today), to: date(checkout), roomIds: ["Siesta 1"] }],
  });
  current.commercialSegments[0].from = current.checkIn;
  current.commercialSegments[0].to = current.checkOut;
  current.transactions.push({
    _id: "synthetic-open-month-prepayment",
    type: "settlementCharge",
    paymentMethod: "Card",
    amount: 300,
    relatedTransactionId: "synthetic-charge",
    createdAt: date(shiftBusinessDateKey(today, -1)),
  });
  await Booking.collection.insertOne(current);
  await StandaloneSale.collection.insertOne({
    saleId: "SYNTHETIC-PRIOR-MONTH-END",
    transactions: [{ type: "laundry", paymentMethod: "Cash", amount: 110, createdAt: date(priorDay) }],
  });
  const prior = syntheticAnalyticsBooking({
    bookingId: "SYNTHETIC-PRIOR-MONTH-END-STAY",
    checkIn: date(priorDay),
    checkOut: date(priorCheckout),
    roomStays: [{ from: date(priorDay), to: date(priorCheckout), roomIds: ["Siesta 1"] }],
  });
  prior.commercialSegments[0].from = prior.checkIn;
  prior.commercialSegments[0].to = prior.checkOut;
  await Booking.collection.insertOne(prior);

  const response = await get("/bookings/analytics?preset=this_month");
  assert.equal(response.status, 200);
  const analytics = await response.json() as ReturnType<typeof import("../src/services/analytics").buildRangeAnalytics>;
  assert.equal(analytics.period.isCurrentMonth, true);
  assert.equal(analytics.onTheBooks, null);
  assert.equal(analytics.period.previousStartDate?.slice(0, 7), priorMonth);
  assert.equal(analytics.stats.previous?.stayRevenue, 1010);
  assert.equal(analytics.stats.previous?.adr, 900);

  const nextStart = shiftBusinessMonth(month, 1) + "-01";
  const drilldown = await get(`/finance/expected-stay-revenue-breakdown?startDate=${month}-01&endDate=${nextStart}`);
  assert.equal(drilldown.status, 200);
  const { totals } = await drilldown.json() as {
    totals: { expectedStayRevenue: number; collectedRevenue: number; unpaidRevenue: number };
  };
  assert.equal(analytics.stats.totalRevenue, totals.expectedStayRevenue);
  assert.equal(analytics.stats.collectedRevenue, totals.collectedRevenue);
  assert.equal(analytics.stats.outstandingBalance, totals.unpaidRevenue);
  assert.equal(analytics.stats.collectedRevenue, 300);
  assert.equal(analytics.stats.outstandingBalance, 600);
});

test("approved standalone corrections reconcile analytics with operational drilldown", async () => {
  const id = new mongoose.Types.ObjectId();
  const before = { type: "slowBoat", paymentMethod: "Transfer", amount: 250 };
  const after = { ...before, amount: 350 };
  await StandaloneSale.collection.insertOne({ saleId: "SYNTHETIC-CORRECTED-SALE", createdBy: "synthetic-staff", transactions: [{ _id: id, ...before, createdAt: date("2026-09-08") }], transactionCorrections: [{ targetTransactionId: String(id), before, after, correctionType: "recorded_mistake", reasonCode: "incorrect_amount", note: "Synthetic correction", correctedBy: "synthetic-admin", correctedAt: date("2026-10-01"), financialChange: true, historical: true, originalBusinessDate: "2026-09-08" }] });
  const analytics = await (await get("/bookings/analytics?month=2026-09")).json() as any;
  const detail = await (await get("/finance/expected-stay-revenue-breakdown?startDate=2026-09-01&endDate=2026-09-30")).json() as any;
  assert.equal(analytics.stats.stayRevenue, 350);
  assert.equal(detail.totals.expectedStayRevenue, 350);
});

test("flexible date ranges, YoY comparison, and validation work end-to-end without leaking PII", async () => {
  for (const invalid of [
    "startDate=2026-09-10&endDate=2026-09-01",
    "startDate=2025-01-01&endDate=2026-06-01",
    "startDate=2026-09-01&endDate=2026-09-30&compare=invalid",
    "startDate=2026-09-01&endDate=2026-09-30&preset=unknown",
    "startDate=2026-02-30&endDate=2026-03-01",
  ]) {
    assert.equal((await get(`/bookings/analytics?${invalid}`)).status, 400);
  }

  const current = syntheticAnalyticsBooking({
    bookingId: "SYNTHETIC-RANGE-CUR",
    checkIn: date("2026-09-02"),
    checkOut: date("2026-09-04"),
    passport: { nationality: "JP" },
  } as any);
  const lastYear = syntheticAnalyticsBooking({
    bookingId: "SYNTHETIC-RANGE-YOY",
    checkIn: date("2025-09-02"),
    checkOut: date("2025-09-04"),
    roomStays: [{ from: date("2025-09-02"), to: date("2025-09-04"), roomIds: ["Siesta 1"] }],
  });
  lastYear.commercialSegments[0].from = date("2025-09-02");
  lastYear.commercialSegments[0].to = date("2025-09-04");
  lastYear.transactions[0].amount = 450;

  await Booking.collection.insertMany([current, lastYear] as any[]);

  const response = await get("/bookings/analytics?startDate=2026-07-01&endDate=2026-09-30&compare=yoy&preset=3m");
  assert.equal(response.status, 200);
  const body = await response.json() as any;
  assert.equal(body.period.compare, "yoy");
  assert.equal(body.period.preset, "3m");
  assert.equal(body.monthlyTrend.length, 3);
  assert.equal(body.stats.stayRevenue, 900);
  assert.equal(body.stats.changes.stayRevenue, 100);
  assert.equal(body.guestOrigins.topCountries[0].countryCode, "JP");
  const json = JSON.stringify(body);
  for (const excluded of [current.name, current.bookingId, "passport", "transactions"]) {
    assert.equal(json.includes(excluded), false);
  }
});

test("flexible date ranges, YoY comparison, room blocks, and validation work end to end", async () => {
  for (const invalid of [
    "startDate=2026-09-10&endDate=2026-09-01",
    "startDate=2025-01-01&endDate=2026-01-10",
    "startDate=2026-09-01",
    "startDate=2026-02-30&endDate=2026-03-01",
    "month=2026-09&compare=invalid",
    "month=2026-09&preset=bogus",
  ]) {
    assert.equal((await get(`/bookings/analytics?${invalid}`)).status, 400);
  }

  const current = syntheticAnalyticsBooking({
    bookingId: "SYNTHETIC-RANGE-2026",
    checkIn: date("2026-08-10"),
    checkOut: date("2026-08-12"),
    roomStays: [{ from: date("2026-08-10"), to: date("2026-08-12"), roomIds: ["Siesta 1"] }],
    passport: { nationality: "GB" } as any,
  });
  current.commercialSegments[0].from = current.checkIn;
  current.commercialSegments[0].to = current.checkOut;
  current.transactions[0].amount = 1000;
  current.transactions[0].paymentMethod = "Card";

  const priorYear = syntheticAnalyticsBooking({
    bookingId: "SYNTHETIC-RANGE-2025",
    checkIn: date("2025-08-10"),
    checkOut: date("2025-08-12"),
    roomStays: [{ from: date("2025-08-10"), to: date("2025-08-12"), roomIds: ["Siesta 1"] }],
  });
  priorYear.commercialSegments[0].from = priorYear.checkIn;
  priorYear.commercialSegments[0].to = priorYear.checkOut;
  priorYear.transactions[0].amount = 500;
  priorYear.transactions[0].paymentMethod = "Card";

  await Booking.collection.insertMany([current, priorYear] as any[]);
  await RoomBlock.collection.insertOne({
    roomIds: ["Window"],
    from: date("2026-08-01"),
    to: date("2026-08-03"),
    reason: "Synthetic maintenance",
    reasonType: "maintenance",
    createdBy: "synthetic-admin",
    createdAt: date("2026-08-01"),
  });

  const res = await get("/bookings/analytics?startDate=2026-07-01&endDate=2026-09-30&compare=yoy&preset=3m");
  assert.equal(res.status, 200);
  const body = await res.json() as any;
  assert.equal(body.period.compare, "yoy");
  assert.equal(body.monthlyTrend.length, 3);
  assert.equal(body.stats.stayRevenue, 1000);
  assert.equal(body.stats.changes.stayRevenue, 100);
  assert.equal(body.roomBlocksSummary.totalBlockedBedNights, 4);
  assert.equal(body.guestOrigins.topCountries[0].countryCode, "GB");
  assert.equal(JSON.stringify(body).includes("passport"), false);
});
