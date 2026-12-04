import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { PassThrough } from "node:stream";
import ExcelJs from "exceljs";
import type { Request, Response } from "express";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import Booking from "../src/models/booking";
import User from "../src/models/user";
import { getBookingsReport } from "../src/controller/documents";
import { exportFilterValues } from "../src/helpers/exportFilters";

// Fabricated records only. No app environment or external database is used.
const from = new Date("2026-08-02T00:00:00+07:00");
const to = new Date("2026-08-04T00:00:00+07:00");
const fixture = (id: string, overrides: Record<string, unknown> = {}): any => {
  const txDate = (overrides.checkIn as Date | undefined) ?? from;
  return {
    bookingId: `SYNTH-${id}`,
    name: `Synthetic ${id}`,
    status: "booked",
    platformId: "BOOK",
    staffUsername: "synthetic-staff",
    checkIn: from,
    checkOut: to,
    nights: 2,
    roomStays: [{ from, to, roomIds: ["Balcony"] }],
    transactions: [
      { _id: new mongoose.Types.ObjectId(), type: "roomCharge", paymentMethod: "Cash", amount: 1000, createdAt: txDate },
      { _id: new mongoose.Types.ObjectId(), type: "deposit", paymentMethod: "Cash", amount: 300, createdAt: txDate },
      { _id: new mongoose.Types.ObjectId(), type: "towel", paymentMethod: "Card", amount: 100, createdAt: txDate },
      { _id: new mongoose.Types.ObjectId(), type: "roomRefund", paymentMethod: "Cash", direction: "out", amount: 200, createdAt: txDate },
    ],
    ...overrides,
  };
};

let memory: MongoMemoryServer;
before(async () => {
  memory = await MongoMemoryServer.create();
  await mongoose.connect(memory.getUri(), { dbName: "hostelflow_export_filters_test" });
});
beforeEach(async () => { await Promise.all([Booking.deleteMany({}), User.deleteMany({})]); });
after(async () => { await mongoose.disconnect(); await memory?.stop(); });

const report = async (query: Record<string, unknown>, legacy = false) => {
  const stream = Object.assign(new PassThrough(), {
    statusCode: 200,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    status(code: number) { this.statusCode = code; return this; },
    json(body: unknown) { this.body = body; return this; },
    setHeader(key: string, value: string) { this.headers[key.toLowerCase()] = value; return this; },
  });
  const chunks: Buffer[] = [];
  stream.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
  await getBookingsReport({ query: { month: "2026-08", ...(legacy ? {} : { filterVersion: "2" }), ...query }, user: { username: "synthetic-admin", admin: true } } as any, stream as any);
  if (stream.statusCode !== 200) return { stream, rows: [] as any[], workbook: undefined };
  const workbook = new ExcelJs.Workbook();
  await workbook.xlsx.load(Buffer.concat(chunks) as any);
  const sheet = workbook.getWorksheet("Bookings")!;
  const rows = [] as any[];
  sheet.eachRow((row, index) => {
    if (index === 1) return;
    rows.push({ id: row.getCell(1).value, channel: row.getCell(6).value, status: row.getCell(7).value, amount: row.getCell(9).value, deposit: row.getCell(10).value, method: row.getCell(11).value, nights: row.getCell(4).value, note: row.getCell(13).value, ...(legacy ? {} : { category: row.getCell(14).value, kind: row.getCell(15).value, parentId: row.getCell(16).value }) });
  });
  return { stream, workbook, rows };
};
const uniqueIds = (rows: any[]) => [...new Set(rows.map((row) => row.id))].sort();
const sum = (rows: any[]) => rows.reduce((total, row) => total + Number(row.amount), 0);

test("booking export requires an administrator before reading report parameters", async (t) => {
  const cases = [
    { name: "no authenticated user", user: undefined },
    { name: "authenticated staff", user: { username: "synthetic-staff", admin: false } },
  ];

  for (const { name, user } of cases) {
    await t.test(name, async () => {
      const readQuery = t.mock.fn(() => ({}));
      const json = t.mock.fn();
      const status = t.mock.fn(() => ({ json }));
      const req = { user, get query() { return readQuery(); } };

      await getBookingsReport(req as unknown as Request, { status } as unknown as Response);

      assert.equal(readQuery.mock.callCount(), 0);
      assert.equal(status.mock.callCount(), 1);
      assert.deepEqual(status.mock.calls[0].arguments, [403]);
      assert.equal(json.mock.callCount(), 1);
    });
  }
});

test("two channels and multiple statuses combine with payment/category dimensions using AND", async () => {
  await Booking.create([
    fixture("BOOK", { status: "checkedIn" }),
    fixture("HOST", { platformId: "HOST", status: "checkedOut" }),
    fixture("AGOD", { platformId: "AGOD", status: "checkedIn" }),
    fixture("BOOKED", { status: "booked" }),
  ]);
  const { rows, stream } = await report({ bookingChannels: "BOOK,HOST", bookingStatuses: "checkedIn,checkedOut", categories: "private", paymentMethods: "Cash,Transfer" });
  assert.equal(stream.statusCode, 200);
  assert.deepEqual(uniqueIds(rows), ["SYNTH-BOOK", "SYNTH-HOST"]);
  assert(rows.every((row) => row.method === "Cash" && row.category === "ห้องพักส่วนตัว"));
  assert.equal(sum(rows), 1600);
});

test("default includes Cancelled and No-Show revenue while excluding Void; Void can be explicitly included for audit", async () => {
  await Booking.create([
    fixture("NORMAL"),
    fixture("CANCELLED", {
      status: "cancelled",
      cancellation: {
        cancellationType: "non_refundable",
        roomReleaseStatus: "released",
        refundAmount: 0,
        keptAmount: 500,
        cancelledAt: from,
        cancelledByStaffUsername: "synthetic-staff",
      },
    }),
    fixture("NO-SHOW", { status: "noShow" }),
    fixture("VOID", { status: "cancelled", voided: true }),
  ]);
  const defaults = await report({});
  assert.deepEqual(uniqueIds(defaults.rows), ["SYNTH-CANCELLED", "SYNTH-NO-SHOW", "SYNTH-NORMAL"]);
  const voids = await report({ bookingStatuses: "voided" });
  assert.deepEqual(uniqueIds(voids.rows), ["SYNTH-VOID"]);
  assert(voids.rows.every((row) => row.status === "Void"));
  assert.equal(sum(voids.rows), 0);
  assert.equal(voids.workbook!.getWorksheet("Bookings")!.getCell("S2").value, 1000);
  assert.equal(voids.workbook!.getWorksheet("Export Info")!.getCell("B10").value, 0);
  const voidRoster = await report({ bookingStatuses: "voided", reportMode: "checkIn" });
  assert.equal(sum(voidRoster.rows), 0);
  assert.equal(voidRoster.workbook!.getWorksheet("Bookings")!.getCell("S2").value, 1000);
  const cancelled = await report({ bookingStatuses: "cancelled" });
  assert.deepEqual(uniqueIds(cancelled.rows), ["SYNTH-CANCELLED"]);
});

test("penalty-free and fully-refunded cancellations produce zero canonical revenue while retained cancellation fees are recognized", async () => {
  const charge = new mongoose.Types.ObjectId();
  const other = new mongoose.Types.ObjectId();
  const written = new mongoose.Types.ObjectId();
  await Booking.create([
    fixture("UNPAID-CANCEL", {
      status: "cancelled",
      platformId: "HOST",
      transactions: [{ _id: charge, type: "roomCharge", paymentMethod: "Unpaid", amount: 500, createdAt: from }],
      cancellation: { cancellationType: "no_payment_received", roomReleaseStatus: "released", refundAmount: 0, keptAmount: 0, cancelledAt: from, cancelledByStaffUsername: "synthetic-staff" },
    }),
    fixture("PARTIAL-CANCEL", {
      status: "cancelled",
      transactions: [
        { _id: other, type: "roomCharge", paymentMethod: "Unpaid", amount: 500, createdAt: from },
        { type: "settlementCharge", paymentMethod: "Cash", direction: "in", amount: 200, relatedTransactionId: String(other), relatedTransactionType: "roomCharge", createdAt: from },
        { type: "cancellationRefund", paymentMethod: "Cash", direction: "out", amount: 200, createdAt: from },
      ],
      cancellation: { cancellationType: "refundable", roomReleaseStatus: "released", refundAmount: 200, keptAmount: 0, cancelledAt: from, cancelledByStaffUsername: "synthetic-staff" },
    }),
    fixture("WRITTEN-CANCEL", {
      status: "cancelled",
      transactions: [
        { _id: written, type: "roomCharge", paymentMethod: "Unpaid", amount: 500, createdAt: from },
        { type: "roomChargeWriteOff", paymentMethod: "Unpaid", direction: "out", amount: 500, relatedTransactionId: String(written), relatedTransactionType: "roomCharge", createdAt: from },
      ],
      cancellation: { cancellationType: "no_payment_received", roomReleaseStatus: "released", refundAmount: 0, keptAmount: 0, cancelledAt: from, cancelledByStaffUsername: "synthetic-staff" },
    }),
    fixture("PAID-CANCEL", {
      status: "cancelled",
      transactions: [
        { type: "roomCharge", paymentMethod: "Cash", amount: 500, createdAt: from },
        { type: "cancellationRefund", paymentMethod: "Cash", direction: "out", amount: 500, createdAt: from },
      ],
      cancellation: { cancellationType: "refundable", roomReleaseStatus: "released", refundAmount: 500, keptAmount: 0, cancelledAt: from, cancelledByStaffUsername: "synthetic-staff" },
    }),
    fixture("RETAINED-CANCEL", {
      status: "cancelled",
      transactions: [{ type: "roomCharge", paymentMethod: "OTA", amount: 500, createdAt: from }],
      cancellation: { cancellationType: "non_refundable", roomReleaseStatus: "released", refundAmount: 0, keptAmount: 500, cancelledAt: from, cancelledByStaffUsername: "synthetic-staff" },
    }),
    fixture("VOID-UNPAID", {
      status: "cancelled",
      voided: true,
      transactions: [{ type: "roomCharge", paymentMethod: "Unpaid", amount: 500, createdAt: from }],
    }),
  ]);
  const cancelled = await report({ bookingStatuses: "cancelled" });
  for (const id of ["UNPAID-CANCEL", "PARTIAL-CANCEL", "WRITTEN-CANCEL", "PAID-CANCEL"]) {
    assert.equal(sum(cancelled.rows.filter((row) => row.id === `SYNTH-${id}`)), 0, id);
  }
  assert.equal(sum(cancelled.rows.filter((row) => row.id === "SYNTH-RETAINED-CANCEL")), 500);
  const voids = await report({ bookingStatuses: "voided" });
  assert.deepEqual(voids.rows.map((row) => row.amount), [0]);
  assert.equal(voids.workbook!.getWorksheet("Bookings")!.getCell("S2").value, 500);
});

test("private, dorm, and services select meaningful rows without copying unrelated revenue", async () => {
  await Booking.create([
    fixture("PRIVATE"), fixture("DORM", { roomStays: [{ from, to, roomId: "Siesta 1" }] }),
  ]);
  const privateOnly = await report({ categories: "private" });
  assert.deepEqual(uniqueIds(privateOnly.rows), ["SYNTH-PRIVATE"]);
  assert.equal(sum(privateOnly.rows), 800);
  const dormOnly = await report({ categories: "dorm" });
  assert.deepEqual(uniqueIds(dormOnly.rows), ["SYNTH-DORM"]);
  assert.equal(sum(dormOnly.rows), 800);
  const services = await report({ categories: "services" });
  assert.equal(services.rows.length, 2);
  assert(services.rows.every((row) => row.category === "บริการเสริมและขายหน้าร้าน" && Number(row.deposit || 0) === 0));
  assert.equal(sum(services.rows), 200);
  assert(services.rows.every((row) => !row.nights));
});

test("mixed room charges remain whole once, distinctly labeled for pivoting, with no estimated amount split", async () => {
  await Booking.create(fixture("MIXED", { roomStays: [{ from, to, roomIds: ["Balcony", "Siesta 1"] }] }));
  for (const categories of ["private", "dorm", "private,dorm"]) {
    const { rows } = await report({ categories });
    assert.equal(rows.length, 2); // one charge and one refund, never one per room
    assert.equal(sum(rows), 800);
    assert(rows.every((row) => String(row.category).startsWith("Mixed")));
    assert.equal(rows[0].amount, 1000);
    assert.match(String(rows[0].note), /ไม่แบ่งยอด/);
  }
  const all = await report({ categories: "private,dorm,services,other" });
  assert.equal(all.rows.length, 3);
  assert.equal(sum(all.rows), 900);
  assert.equal(all.workbook!.getWorksheet("Export Info")!.getCell("B8").value, 1);
});

test("all selections reconcile amounts, deposits stay separate, and every empty selection produces a header-only workbook", async () => {
  await Booking.create(fixture("ALL"));
  const allowed = exportFilterValues();
  const allQuery = Object.fromEntries(Object.entries(allowed).map(([key, values]) => [key, values.join(",")]));
  const all = await report(allQuery);
  assert.equal(sum(all.rows), 900);
  assert.equal(all.rows.reduce((total, row) => total + Number(row.deposit || 0), 0), 300);
  assert.equal(all.rows.length, 3);
  assert.equal(all.workbook!.getWorksheet("Bookings")!.getColumn(9).numFmt, '#,##0.00 "บาท"');
  for (const key of Object.keys(allowed)) {
    const empty = await report({ [key]: "" });
    assert.equal(empty.stream.statusCode, 200);
    assert.equal(empty.rows.length, 0);
  }
});

test("a matching service payment never admits an unrelated accommodation payment", async () => {
  await Booking.create(fixture("METHOD"));
  const { rows } = await report({ paymentMethods: "Card" });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].category, "บริการเสริมและขายหน้าร้าน");
  assert.equal(rows[0].amount, 100);
});

test("split cash and card exports keep gross allocations and deduct a linked refund once", async () => {
  const chargeId = new mongoose.Types.ObjectId();
  const cashReceiptId = new mongoose.Types.ObjectId();
  await Booking.create(fixture("SPLIT-REFUND", {
    transactions: [
      { _id: chargeId, type: "roomCharge", paymentMethod: "Unpaid", amount: 100.01, createdAt: from },
      { _id: cashReceiptId, type: "settlementCharge", paymentMethod: "Cash", amount: 60.34, relatedTransactionId: String(chargeId), relatedTransactionType: "roomCharge", createdAt: from },
      { type: "settlementCharge", paymentMethod: "Card", amount: 39.67, relatedTransactionId: String(chargeId), relatedTransactionType: "roomCharge", createdAt: from },
      { type: "roomRefund", paymentMethod: "Cash", amount: 20.14, relatedTransactionId: String(cashReceiptId), relatedTransactionType: "settlementCharge", createdAt: from },
    ],
  }));

  const cash = await report({ paymentMethods: "Cash" });
  const card = await report({ paymentMethods: "Card" });
  const combined = await report({ paymentMethods: "Cash,Card" });
  const unfiltered = await report({});
  const amounts = (rows: typeof cash.rows) => rows.map((row) => row.amount).sort((a, b) => a - b);
  assert.deepEqual(amounts(cash.rows), [-20.14, 60.34]);
  assert.deepEqual(amounts(card.rows), [39.67]);
  assert.deepEqual(amounts(combined.rows), [-20.14, 100.01]);
  assert.deepEqual(amounts(unfiltered.rows), [-20.14, 100.01]);
  assert.equal(unfiltered.workbook!.getWorksheet("Export Info")!.getCell("B10").value, 79.87);
});

test("channel filters apply to extension and transaction rows, not just their parent booking", async () => {
  const originalId = new mongoose.Types.ObjectId();
  const extensionId = new mongoose.Types.ObjectId();
  const middle = new Date("2026-08-03T00:00:00+07:00");
  await Booking.create(fixture("SEGMENTS", {
    transactions: [
      { _id: originalId, type: "roomCharge", paymentMethod: "Cash", amount: 600, createdAt: from },
      { _id: extensionId, type: "roomCharge", paymentMethod: "Card", amount: 400, sourceAction: "EXTEND_BOOKING", createdAt: from },
      { type: "towel", paymentMethod: "Card", amount: 100, platformId: "BOOK", createdAt: from },
      { type: "laundry", paymentMethod: "Card", amount: 50, platformId: "HOST", createdAt: from },
    ],
    commercialSegments: [
      { kind: "original", from, to: middle, platformId: "BOOK", amount: 600, transactionId: String(originalId), createdBy: "synthetic-staff", createdAt: from },
      { kind: "extension", from: middle, to, platformId: "HOST", amount: 400, transactionId: String(extensionId), createdBy: "synthetic-staff", createdAt: from },
    ],
  }));
  const host = await report({ bookingChannels: "HOST" });
  assert.equal(host.rows.length, 2);
  assert.equal(sum(host.rows), 450);
  assert(host.rows.every((row) => row.channel === "Hostelworld"));
  const both = await report({ bookingChannels: ["BOOK", "HOST"] });
  assert.equal(sum(both.rows), 1150);
});

for (const throughSettlement of [false, true]) {
  test(`extension refunds inherit their charge's channel and room category${throughSettlement ? " through a settlement receipt" : ""}`, async () => {
    const originalId = new mongoose.Types.ObjectId();
    const extensionId = new mongoose.Types.ObjectId();
    const receiptId = new mongoose.Types.ObjectId();
    const middle = new Date("2026-08-03T00:00:00+07:00");
    await Booking.create(fixture("EXTENSION-REFUND", {
      roomStays: [
        { from, to: middle, roomIds: ["Balcony"] },
        { from: middle, to, roomIds: ["Siesta 1"] },
      ],
      transactions: [
        { _id: originalId, type: "roomCharge", paymentMethod: "Cash", amount: 1000 },
        { _id: extensionId, type: "roomCharge", paymentMethod: throughSettlement ? "Unpaid" : "Cash", amount: 400, sourceAction: "EXTEND_BOOKING" },
        ...(throughSettlement ? [{ _id: receiptId, type: "settlementCharge", paymentMethod: "Cash", amount: 400, relatedTransactionId: String(extensionId), relatedTransactionType: "roomCharge" }] : []),
        { type: "roomRefund", paymentMethod: "Cash", direction: "out", amount: 200, relatedTransactionId: String(throughSettlement ? receiptId : extensionId) },
      ],
      commercialSegments: [
        { kind: "original", from, to: middle, platformId: "BOOK", amount: 1000, transactionId: String(originalId), createdBy: "synthetic-staff", createdAt: from },
        { kind: "extension", from: middle, to, platformId: "HOST", amount: 400, transactionId: String(extensionId), createdBy: "synthetic-staff", createdAt: from },
      ],
    }));
    const host = await report({ bookingChannels: "HOST", categories: "dorm" });
    assert.deepEqual(host.rows.map((row) => row.amount), [400, -200]);
    assert.equal(sum(host.rows), 200);
    assert(host.rows.every((row) => row.channel === "Hostelworld" && row.category === "ห้องพักรวม"));
    assert.equal(host.rows[1].method, "Cash");
    const book = await report({ bookingChannels: "BOOK" });
    assert.deepEqual(book.rows.map((row) => row.amount), [1000]);
    const privateOnly = await report({ categories: "private" });
    assert.deepEqual(privateOnly.rows.map((row) => row.amount), [1000]);
  });
}

test("card surcharges are separated into Other Revenue and settlement receipts do not double-count charges", async () => {
  const serviceId = new mongoose.Types.ObjectId();
  await Booking.create(fixture("LINKED", { transactions: [
    { _id: serviceId, type: "towel", paymentMethod: "Unpaid", amount: 100, createdAt: from },
    { type: "settlementCharge", paymentMethod: "Card", amount: 100, relatedTransactionId: String(serviceId), relatedTransactionType: "towel", createdAt: from },
    { type: "cardSurcharge", paymentMethod: "Card", amount: 3, relatedTransactionId: String(serviceId), relatedTransactionType: "towel", createdAt: from },
  ] }));
  const servicesOnly = await report({ categories: "services" });
  assert.equal(servicesOnly.rows.length, 1);
  assert.equal(sum(servicesOnly.rows), 100);
  const combined = await report({ categories: "services,other" });
  assert.equal(combined.rows.length, 2);
  assert.equal(sum(combined.rows), 103);
});

test("single-selection requests and date-range exports use canonical revenue workbook with Revenue Date column", async () => {
  await Booking.create([fixture("LEGACY"), fixture("OTHER", { platformId: "HOST" })]);
  const legacy = await report({ bookingChannel: "BOOK", bookingStatus: "booked", paymentMethod: "Card" }, true);
  assert.deepEqual(uniqueIds(legacy.rows), ["SYNTH-LEGACY"]);
  assert.equal(sum(legacy.rows), 100);
  assert.equal(legacy.workbook!.getWorksheet("Bookings")!.columnCount, 19);
  assert.equal(legacy.workbook!.getWorksheet("Bookings")!.getRow(1).getCell(18).value, "วันที่รับรู้รายได้");

  // Date-range export (startDate inclusive, endDate exclusive) matches month export
  const ranged = await report({ month: undefined, startDate: "2026-08-01", endDate: "2026-09-01", bookingChannels: "BOOK" });
  assert.deepEqual(uniqueIds(ranged.rows), ["SYNTH-LEGACY"]);
  assert.equal(sum(ranged.rows), 900);
});

test("invalid filter and month parameters are rejected before producing Excel", async () => {
  for (const query of [{ categories: "invalid" }, { bookingChannels: { $ne: "BOOK" } }, { month: "2026-99" }, { bookingStatuses: "all" }]) {
    const result = await report(query);
    assert.equal(result.stream.statusCode, 400);
  }
});

test("export ranges reject impossible dates and accept a valid leap day", async () => {
  for (const query of [
    { startDate: "2026-02-30", endDate: "2026-03-04" },
    { startDate: "2026-02-01", endDate: "2026-02-29" },
    { startDate: "2026-13-01", endDate: "2026-12-01" },
    { startDate: ["2026-08-01", "2026-08-02"] },
  ]) {
    const result = await report(query);
    assert.equal(result.stream.statusCode, 400);
    assert.equal(result.workbook, undefined);
  }
  const leapDay = await report({ startDate: "2024-02-29", endDate: "2024-03-01" });
  assert.equal(leapDay.stream.statusCode, 200);
  assert(leapDay.workbook);
});

test("effective transaction corrections drive both selected payment method and Excel amounts", async () => {
  const serviceId = new mongoose.Types.ObjectId();
  const roomId = new mongoose.Types.ObjectId();
  const before = { type: "towel", paymentMethod: "Card", amount: 100, createdAt: from };
  const after = { type: "towel", paymentMethod: "Cash", amount: 40 };
  const room = { type: "roomCharge", paymentMethod: "Cash", amount: 1000, createdAt: from };
  await Booking.create(fixture("CORRECTED", {
    transactions: [{ _id: serviceId, ...before }, { _id: roomId, ...room }],
    transactionCorrections: [{
      targetTransactionId: String(serviceId), before, after,
      correctionType: "recorded_mistake", reasonCode: "other", note: "Synthetic correction",
      correctedBy: "synthetic-admin", correctedAt: from, financialChange: true, originalBusinessDate: "2026-08-02",
    }, {
      targetTransactionId: String(roomId), before: room, after: { ...room, amount: 900 },
      correctionType: "recorded_mistake", reasonCode: "incorrect_amount", note: "Synthetic room correction",
      correctedBy: "synthetic-admin", correctedAt: from, financialChange: true, originalBusinessDate: "2026-08-02",
    }],
  }));
  const cash = await report({ categories: "services", paymentMethods: "Cash" });
  assert.equal(cash.rows.length, 1);
  assert.equal(sum(cash.rows), 40);
  const history = cash.workbook!.getWorksheet("Corrections")!;
  assert.equal(history.rowCount, 2);
  assert.equal(history.getRow(2).getCell(4).value, 100);
  assert.equal(history.getRow(2).getCell(5).value, 40);
  const card = await report({ categories: "services", paymentMethods: "Card" });
  assert.equal(card.rows.length, 0);
  const privateRooms = await report({ categories: "private", paymentMethods: "Cash" });
  const privateHistory = privateRooms.workbook!.getWorksheet("Corrections")!;
  assert.equal(privateHistory.rowCount, 2);
  assert.equal(privateHistory.getRow(2).getCell(5).value, 900);
});

test("new filter path keeps the inclusive Bangkok check-in month and exclusive next-month boundary", async () => {
  const bookingAt = (id: string, date: string) => {
    const start = new Date(date);
    const end = new Date(start.getTime() + 86400000);
    return fixture(id, { checkIn: start, checkOut: end, roomStays: [{ from: start, to: end, roomIds: ["Balcony"] }] });
  };
  await Booking.create([
    bookingAt("JULY", "2026-07-31T23:59:59+07:00"),
    bookingAt("AUG-FIRST", "2026-08-01T00:00:00+07:00"),
    bookingAt("AUG-LAST", "2026-08-31T23:59:59+07:00"),
    bookingAt("SEPTEMBER", "2026-09-01T00:00:00+07:00"),
  ]);
  const { rows } = await report({});
  assert.deepEqual(uniqueIds(rows), ["SYNTH-AUG-FIRST", "SYNTH-AUG-LAST"]);
});
