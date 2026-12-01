import assert from "node:assert/strict";
import test from "node:test";
import { buildAnalytics, buildRangeAnalytics, percentageChange, resolveAnalyticsPeriod } from "../src/services/analytics";
import { businessDateKey, businessMonthBounds, shiftBusinessMonth } from "../src/helpers/businessDateHelpers";
import { HOUSE_USE_ROOM_BLOCK_REASON } from "../src/models/roomBlock";
import type { commercialSegment, TransactionCorrection } from "../src/models/booking";
import { summarizeExpectedStayRevenue } from "../src/helpers/expectedStayRevenueHelpers";
import { syntheticAnalyticsBooking as fixture, syntheticDate as date } from "./fixtures/analyticsFixtures";

test("Bangkok month boundaries, leap years, and year rollover do not depend on server timezone", () => {
  assert.equal(businessMonthBounds("2026-09")!.start.toISOString(), "2026-08-31T17:00:00.000Z");
  assert.equal(businessDateKey(new Date("2026-08-31T18:00:00Z")), "2026-09-01");
  assert.equal(shiftBusinessMonth("2026-01", -1), "2025-12");
  assert.equal(buildAnalytics([], [], "2028-02").dailyTrend.length, 29);
  for (const invalid of ["2026-13", "2026-9", "oops", "0000-01"]) assert.equal(businessMonthBounds(invalid), null);
});

test("empty analytics shows real zeroes and never NaN or fabricated growth", () => {
  const result = buildAnalytics([], [], "2026-09");
  assert.equal(result.stats.stayRevenue, 0);
  assert.equal(result.stats.occupancy, 0);
  assert.equal(result.dailyTrend.length, 30);
  assert.equal(result.stats.revpab, 0);
  assert.equal(result.channels.length, 5);
  assert.equal(result.outlook[0].startDate, "2026-10-01");
  assert.equal(result.outlook[0].endDate, "2026-10-31");
  assert.equal(result.outlook[1].endDate, "2026-10-30");
  assert.equal(result.outlook[3].endDate, "2026-12-29");
  assert.equal(percentageChange(100, 0), null);
  assert.equal(percentageChange(0, 0), 0);
  assert.equal(percentageChange(0, 100), -100);
  assert.equal(JSON.stringify(result).includes("NaN"), false);
});

test("daily bars, breakdown, unpaid balance and inventory reconcile with correction-aware ESR", () => {
  const record = fixture();
  record.transactions.push(
    { _id: "synthetic-settlement", type: "settlementCharge", relatedTransactionType: "roomCharge", relatedTransactionId: "synthetic-charge", paymentMethod: "Cash", amount: 300 },
    { _id: "synthetic-refund", type: "roomRefund", paymentMethod: "Unpaid", amount: 100 },
    { _id: "synthetic-tour", type: "slowBoat", paymentMethod: "Cash", amount: 200, createdAt: date("2026-09-08") },
    { _id: "synthetic-deposit", type: "deposit", paymentMethod: "Cash", amount: 700, createdAt: date("2026-09-02") },
    { _id: "synthetic-deposit-refund", type: "depositRefund", paymentMethod: "Cash", amount: 700, createdAt: date("2026-09-04") },
  );
  const result = buildAnalytics([record], [], "2026-09");
  assert.equal(result.stats.stayRevenue, 1000);
  assert.equal(result.stats.outstandingBalance, 500);
  assert.equal(result.stats.revpab, 0.51); // Room revenue only, divided by 52 x 30.
  assert.equal(result.dailyTrend[1].revenue, 800);
  assert.equal(result.dailyTrend[7].revenue, 200);
  assert.equal(result.dailyTrend.reduce((sum, day) => sum + day.revenue, 0), result.totalRevenue);
  assert.equal(result.revenueGroups.reduce((sum, group) => sum + group.amount, 0), result.totalRevenue);
  assert.equal(result.inventory.reduce((sum, group) => sum + group.revenue, 0), 800);
  assert.deepEqual(result.inventory.map((group) => group.revenue), [266.67, 533.33]);
  assert.equal(result.channels.find((channel) => channel.id === "BOOK")!.revenue, 800);
  const bounds = businessMonthBounds("2026-09")!;
  assert.equal(result.totalRevenue, summarizeExpectedStayRevenue([record], bounds.start, bounds.end).expectedStayRevenue);
});

test("original and extension charges retain their start month and zero corrections remain zero", () => {
  const record = fixture({ checkIn: date("2026-08-30"), checkOut: date("2026-09-04") });
  record.commercialSegments[0].from = date("2026-08-30");
  record.commercialSegments[0].to = date("2026-09-02");
  record.commercialSegments.push({ ...record.commercialSegments[0], kind: "extension", from: date("2026-09-02"), to: date("2026-09-04"), amount: 400, platformId: "WALK", transactionId: "synthetic-extension" } as commercialSegment);
  record.transactions.push({ _id: "synthetic-extension", type: "roomCharge", paymentMethod: "Unpaid", amount: 400 });
  let result = buildAnalytics([record], [], "2026-09");
  assert.equal(result.stats.stayRevenue, 400);
  assert.equal(result.revenueGroups[0].amount, 0);
  assert.equal(result.revenueGroups[1].amount, 400);
  assert.equal(result.channels.find((channel) => channel.id === "WALK")!.bookings, 1);
  const correction: TransactionCorrection = { targetTransactionId: "synthetic-extension", after: { type: "roomCharge", amount: 0, paymentMethod: "Unpaid" }, before: { type: "roomCharge", amount: 400, paymentMethod: "Unpaid" }, correctionType: "charge_change", reasonCode: "waived_fee", note: "Synthetic waiver", correctedBy: "synthetic-analytics-admin", correctedAt: date("2026-10-01"), financialChange: true, originalBusinessDate: "2026-09-02" };
  record.transactionCorrections = [correction];
  result = buildAnalytics([record], [], "2026-09");
  assert.equal(result.stats.stayRevenue, 0);
  assert.equal(result.stats.outstandingBalance, 0);
});

test("cancelled, voided and no-show rooms are excluded, services still follow existing ESR policy", () => {
  const records = [fixture({ status: "cancelled" }), fixture({ status: "noShow" }), fixture({ voided: true })];
  const result = buildAnalytics(records, [], "2026-09");
  assert.equal(result.totalRevenue, 0);
  assert.equal(result.stats.occupancy, 0);
  assert.ok(result.channels.every((channel) => channel.bookings === 0));
});

test("KPI occupancy excludes standalone blocks from sold capacity", () => {
  const blocks = [
    { roomIds: ["Balcony"], from: date("2026-09-01"), to: date("2026-09-05"), reason: HOUSE_USE_ROOM_BLOCK_REASON, reasonType: "house_use" as const, releasedAt: new Date("2026-09-03T18:00:00Z") },
    { roomIds: ["Window"], from: date("2026-09-01"), to: date("2026-09-30"), reason: "Synthetic maintenance", reasonType: "maintenance" as const },
  ];
  const result = buildAnalytics([fixture()], blocks, "2026-09");
  assert.equal(result.dailyTrend[0].occupancy, 0);
  assert.equal(result.dailyTrend[1].occupancy, 5.77); // Balcony overlapping booking counted once.
  assert.equal(result.dailyTrend[3].occupancy, 0); // Stop on Bangkok release date.
  assert.equal(result.stats.occupancy, 0.38); // Six sold bed-nights / (52 x 30).
  assert.equal(result.inventory.find((item) => item.id === "private")!.occupancy, 1.33);
});

test("early settlement preserves booked occupancy and the existing average nights calculation", () => {
  const record = fixture({ status: "checkedOut", checkout: { earlyCheckOut: true, checkedOutAt: new Date("2026-09-03T05:00:00Z"), roomReleaseStatus: "blocked" } as any });
  const result = buildAnalytics([record], [], "2026-09");
  assert.equal(result.dailyTrend[1].occupancy, 5.77);
  assert.equal(result.dailyTrend[2].occupancy, 5.77);
  assert.equal(result.channels.find((channel) => channel.id === "BOOK")!.averageNights, 1);
});

test("forward windows use unique booked capacity and exclude internal use", () => {
  const record = fixture({ checkIn: date("2026-10-01"), checkOut: date("2026-10-31"), roomStays: [{ from: date("2026-10-01"), to: date("2026-10-31"), roomIds: ["Siesta 1"] }] });
  const blocks = [{ roomIds: ["Balcony"], from: date("2026-10-01"), to: date("2026-10-31"), reason: HOUSE_USE_ROOM_BLOCK_REASON, reasonType: "house_use" as const }];
  const result = buildAnalytics([record, record], blocks, "2026-09");
  assert.equal(result.stats.forwardOccupancy, 1.86); // 30 sold bed-nights / 1612.
  assert.equal(result.outlook[1].occupancy, 1.92);
  assert.equal(result.outlook[3].occupancy, 0.64);
  assert.ok(result.outlook.every((item) => !("change" in item)));
});

test("missing room placement is reported rather than inventing an inventory allocation", () => {
  const result = buildAnalytics([fixture({ roomStays: [] })], [], "2026-09");
  assert.equal(result.unallocatedRoomRevenue, 900);
  assert.ok(result.inventory.every((item) => item.revenue === 0));
  assert.equal(result.totalRevenue, 900);
});

test("multi-month ranges, YoY comparison, and leap-year clamping resolve accurately", () => {
  const q3 = resolveAnalyticsPeriod({ startDate: "2026-07-01", endDate: "2026-09-30", compare: "previous", preset: "3m" });
  assert.equal(q3.days, 92);
  assert.equal(q3.previousStartDate, "2026-04-01");
  assert.equal(q3.previousEndDate, "2026-06-30");

  const yoyLeap = resolveAnalyticsPeriod({ startDate: "2028-02-01", endDate: "2028-02-29", compare: "yoy", preset: "month" });
  assert.equal(yoyLeap.previousStartDate, "2027-02-01");
  assert.equal(yoyLeap.previousEndDate, "2027-02-28");

  const custom = resolveAnalyticsPeriod({ startDate: "2026-09-10", endDate: "2026-09-19", compare: "previous" });
  assert.equal(custom.days, 10);
  assert.equal(custom.previousStartDate, "2026-08-31");
  assert.equal(custom.previousEndDate, "2026-09-09");

  assert.throws(() => resolveAnalyticsPeriod({ startDate: "2025-01-01", endDate: "2026-06-01" }));
  assert.throws(() => resolveAnalyticsPeriod({ startDate: "2026-09-10", endDate: "2026-09-01" }));
});

test("range analytics computes payment mix, itemized services, room groups, behavior, and YoY deltas", () => {
  const current = fixture({
    bookingId: "SYNTHETIC-CUR-1",
    checkIn: date("2026-09-02"),
    checkOut: date("2026-09-05"),
    passport: { nationality: "DE" },
    createdAt: date("2026-08-23"),
  } as any);
  current.transactions = [
    { _id: "cur-room", type: "roomCharge", paymentMethod: "OTA", amount: 900, createdAt: date("2026-09-02") },
    { _id: "cur-moto", type: "motorbike", paymentMethod: "Cash", amount: 300, createdAt: date("2026-09-03") },
    { _id: "cur-laundry", type: "laundry", paymentMethod: "Transfer", amount: 120, createdAt: date("2026-09-03") },
  ];
  current.commercialSegments[0].transactionId = "cur-room";

  const cancelled = fixture({
    bookingId: "SYNTHETIC-CXL-1",
    status: "cancelled",
    checkIn: date("2026-09-06"),
    checkOut: date("2026-09-08"),
  });

  const lastYear = fixture({
    bookingId: "SYNTHETIC-YOY-1",
    checkIn: date("2025-09-02"),
    checkOut: date("2025-09-04"),
    roomStays: [{ from: date("2025-09-02"), to: date("2025-09-04"), roomIds: ["Siesta 1"] }],
  });
  lastYear.commercialSegments[0].from = date("2025-09-02");
  lastYear.commercialSegments[0].to = date("2025-09-04");
  lastYear.transactions = [
    { _id: "yoy-room", type: "roomCharge", paymentMethod: "OTA", amount: 600, createdAt: date("2025-09-02") },
  ];
  lastYear.commercialSegments[0].transactionId = "yoy-room";

  const blocks = [
    { roomIds: ["Window"], from: date("2026-09-01"), to: date("2026-09-04"), reason: "Synthetic repair", reasonType: "maintenance" as const },
  ];

  const result = buildRangeAnalytics(
    [current, cancelled, lastYear],
    blocks,
    { startDate: "2026-09-01", endDate: "2026-09-30", compare: "yoy", preset: "month" },
  );

  assert.equal(result.period.compare, "yoy");
  assert.equal(result.stats.stayRevenue, 1320);
  assert.equal(result.stats.collectedRevenue, 1320);
  assert.equal(result.stats.collectionRate, 100);
  assert.equal(result.stats.changes.stayRevenue, 120); // (1320 - 600) / 600 = 120%
  assert.equal(result.paymentMethods.find((m) => m.method === "OTA")!.amount, 900);
  assert.equal(result.paymentMethods.find((m) => m.method === "Cash")!.amount, 300);
  assert.equal(result.paymentMethods.find((m) => m.method === "Transfer")!.amount, 120);
  assert.equal(result.serviceBreakdown.length, 2);
  assert.equal(result.serviceBreakdown[0].type, "motorbike");
  assert.equal(result.serviceBreakdown[0].revenue, 300);
  assert.equal(result.roomGroups.length, 9);
  assert.equal(result.roomBlocksSummary.totalBlockedBedNights, 6); // Window (cap 2) x 3 nights
  assert.equal(result.bookingBehavior.cancelledCount, 1);
  assert.equal(result.bookingBehavior.cancellationRate, 50);
  assert.equal(result.bookingBehavior.avgLeadTimeDays, 10);
  assert.equal(result.guestOrigins.recordedCount, 1);
  assert.equal(result.guestOrigins.topCountries[0].countryCode, "DE");
  assert.equal(result.dayOfWeek.length, 7);
  assert.equal(JSON.stringify(result).includes("passport"), false);
});

test("multi-month ranges switch trendSeries granularity to week and month appropriately", () => {
  const threeMonth = buildRangeAnalytics([], [], { startDate: "2026-07-01", endDate: "2026-09-30", preset: "3m" });
  assert.equal(threeMonth.trendSeries.granularity, "week");
  assert.equal(threeMonth.monthlyTrend.length, 3);

  const sixMonth = buildRangeAnalytics([], [], { startDate: "2026-04-01", endDate: "2026-09-30", preset: "6m" });
  assert.equal(sixMonth.trendSeries.granularity, "month");
  assert.equal(sixMonth.monthlyTrend.length, 6);
  assert.equal(sixMonth.trendSeries.points.length, 6);
});

test("flexible period resolution supports multi-month, YoY, leap-year clamping, and rejects >366 days", () => {
  const q3 = resolveAnalyticsPeriod({ startDate: "2026-07-01", endDate: "2026-09-30", compare: "previous", preset: "3m" });
  assert.equal(q3.previousStartDate, "2026-04-01");
  assert.equal(q3.previousEndDate, "2026-06-30");
  assert.equal(q3.days, 92);

  const yoyLeap = resolveAnalyticsPeriod({ startDate: "2028-02-01", endDate: "2028-02-29", compare: "yoy", preset: "month" });
  assert.equal(yoyLeap.previousStartDate, "2027-02-01");
  assert.equal(yoyLeap.previousEndDate, "2027-02-28");

  const custom10 = resolveAnalyticsPeriod({ startDate: "2026-09-11", endDate: "2026-09-20", compare: "previous", preset: "custom" });
  assert.equal(custom10.previousStartDate, "2026-09-01");
  assert.equal(custom10.previousEndDate, "2026-09-10");

  assert.throws(() => resolveAnalyticsPeriod({ startDate: "2025-01-01", endDate: "2026-01-05" }));
  assert.throws(() => resolveAnalyticsPeriod({ startDate: "2026-09-10", endDate: "2026-09-01" }));
});

test("multi-month YoY analytics computes trend granularity, payment mix, services, room groups, behavior, and privacy-safe origins", () => {
  const current = fixture({
    bookingId: "SYNTHETIC-YOY-CURRENT",
    checkIn: date("2026-07-10"),
    checkOut: date("2026-07-14"),
    roomStays: [{ from: date("2026-07-10"), to: date("2026-07-14"), roomIds: ["Siesta 1", "Balcony"] }],
    passport: { nationality: "DE" } as any,
  });
  current.commercialSegments[0].from = current.checkIn;
  current.commercialSegments[0].to = current.checkOut;
  current.commercialSegments[0].createdAt = date("2026-07-05");
  current.transactions[0].amount = 1200;
  current.transactions[0].paymentMethod = "OTA";
  current.transactions.push(
    { _id: "syn-bike", type: "motorbike", paymentMethod: "Cash", amount: 300, createdAt: date("2026-07-11") },
    { _id: "syn-boat", type: "slowBoat", paymentMethod: "Transfer", amount: 500, createdAt: date("2026-07-12") },
  );

  const cancelled = fixture({
    bookingId: "SYNTHETIC-YOY-CANCEL",
    status: "cancelled",
    checkIn: date("2026-08-05"),
    checkOut: date("2026-08-07"),
  });

  const lastYear = fixture({
    bookingId: "SYNTHETIC-YOY-PRIOR",
    checkIn: date("2025-07-10"),
    checkOut: date("2025-07-12"),
    roomStays: [{ from: date("2025-07-10"), to: date("2025-07-12"), roomIds: ["Siesta 1"] }],
  });
  lastYear.commercialSegments[0].from = lastYear.checkIn;
  lastYear.commercialSegments[0].to = lastYear.checkOut;
  lastYear.transactions[0].amount = 1000;
  lastYear.transactions[0].paymentMethod = "Cash";

  const blocks = [
    { roomIds: ["Window"], from: date("2026-07-01"), to: date("2026-07-04"), reason: "Synthetic repair", reasonType: "maintenance" as const },
  ];

  const result = buildRangeAnalytics(
    [current, cancelled, lastYear],
    blocks,
    { startDate: "2026-07-01", endDate: "2026-09-30", compare: "yoy", preset: "3m" },
  );

  assert.equal(result.period.compare, "yoy");
  assert.equal(result.period.previousStartDate, "2025-07-01");
  assert.equal(result.trendSeries.granularity, "week");
  assert.equal(result.monthlyTrend.length, 3);
  assert.equal(result.stats.stayRevenue, 2000);
  assert.equal(result.stats.collectedRevenue, 2000);
  assert.equal(result.stats.collectionRate, 100);
  assert.equal(result.stats.changes.stayRevenue, 100);
  assert.equal(result.paymentMethods.find((m) => m.method === "OTA")!.amount, 1200);
  assert.equal(result.paymentMethods.find((m) => m.method === "Cash")!.amount, 300);
  assert.equal(result.paymentMethods.find((m) => m.method === "Transfer")!.amount, 500);
  assert.equal(result.serviceBreakdown.length, 2);
  assert.equal(result.serviceBreakdown[0].type, "slowBoat");
  assert.equal(result.roomGroups.length, 9);
  assert.equal(result.roomGroups.find((g) => g.id === "Siesta")!.soldBedNights, 4);
  assert.equal(result.roomGroups.find((g) => g.id === "Balcony")!.soldBedNights, 8);
  assert.equal(result.dayOfWeek.length, 7);
  assert.equal(result.roomBlocksSummary.totalBlockedBedNights, 6);
  assert.equal(result.bookingBehavior.cancelledCount, 1);
  assert.equal(result.bookingBehavior.avgLeadTimeDays, 5);
  assert.equal(result.guestOrigins.recordedCount, 1);
  assert.equal(result.guestOrigins.topCountries[0].countryCode, "DE");
  assert.equal(JSON.stringify(result).includes("passport"), false);
});
