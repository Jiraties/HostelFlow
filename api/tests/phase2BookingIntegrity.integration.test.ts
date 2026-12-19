import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import os from "node:os";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";

import Activity from "../src/models/activity";
import Booking, { type PlatformId } from "../src/models/booking";
import CashShift from "../src/models/cashShift";
import MutationIdempotencyKey from "../src/models/mutationIdempotencyKey";
import RoomMutationLock from "../src/models/roomMutationLock";
import { recordFinancialAction } from "../src/controller/focusedBookingActions";
import { correctTransaction } from "../src/controller/transactionCorrections";

type BookingController = typeof import("../src/controller/booking");
type CapturedResponse = {
  statusCode: number;
  body: any;
  status: (code: number) => CapturedResponse;
  json: (body: any) => CapturedResponse;
  setHeader: () => CapturedResponse;
};

const response = (): CapturedResponse => ({
  statusCode: 200,
  body: undefined,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
  setHeader() {
    return this;
  },
});

const request = ({
  body = {},
  params = {},
  query = {},
  method = "PATCH",
  url = "/synthetic",
  key = crypto.randomUUID(),
  admin = true,
}: {
  body?: Record<string, unknown>;
  params?: Record<string, string>;
  query?: Record<string, unknown>;
  method?: string;
  url?: string;
  key?: string;
  admin?: boolean;
}) =>
  ({
    body,
    params,
    query,
    method,
    originalUrl: url,
    user: {
      userId: admin ? "admin-id" : "staff-id",
      username: admin ? "admin" : "staff",
      admin,
    },
    get: (name: string) => (name === "Idempotency-Key" ? key : undefined),
  }) as any;

const localDate = (offsetDays = 0) => {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
};

const businessDateKey = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value;
  return `${value("year")}-${value("month")}-${value("day")}`;
};

const bookingFixture = async (bookingId: string, roomId = "Balcony") =>
  Booking.create({
    revision: 0,
    name: "Synthetic Guest",
    bookingId,
    status: "booked",
    platformId: "WALK",
    staffUsername: "admin",
    checkIn: new Date(`${localDate()}T00:00:00`),
    checkOut: new Date(`${localDate(1)}T00:00:00`),
    nights: 1,
    roomStays: [
      {
        roomIds: [roomId],
        from: new Date(`${localDate()}T00:00:00`),
        to: new Date(`${localDate(1)}T00:00:00`),
      },
    ],
    transactions: [
      { type: "roomCharge", paymentMethod: "Unpaid", amount: 500 },
    ],
  });

let replicaSet: MongoMemoryReplSet;
let controller: BookingController;

before(async () => {
  replicaSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replicaSet.getUri(), { dbName: "hostelflow_phase2" });
  await Promise.all([
    Activity.syncIndexes(),
    Booking.syncIndexes(),
    CashShift.syncIndexes(),
    MutationIdempotencyKey.syncIndexes(),
    RoomMutationLock.syncIndexes(),
  ]);

  process.env.CRYPTO_SECRET = "11".repeat(32);
  const previousCwd = process.cwd();
  process.chdir(os.tmpdir());
  controller = require("../src/controller/booking");
  process.chdir(previousCwd);
});

after(async () => {
  await new Promise((resolve) => setTimeout(resolve, 50));
  await mongoose.disconnect();
  await replicaSet.stop();
});

beforeEach(async () => {
  await Promise.all(
    Object.values(mongoose.connection.collections).map((collection) =>
      collection.deleteMany({}),
    ),
  );
});

const editRequest = (bookingId: string, name: string, expectedRevision = 0) =>
  request({
    body: {
      expectedRevision,
      booking: {
        name,
        checkIn: localDate(),
        checkOut: localDate(1),
        platformId: "WALK",
        note: "synthetic edit",
      },
    },
    params: { bookingId },
    url: `/bookings/editBooking/${bookingId}`,
  });

test("two edits from the same revision cannot both commit", async () => {
  await bookingFixture("EDIT-1");
  const first = response();
  const second = response();
  await Promise.all([
    controller.editBooking(editRequest("EDIT-1", "Edit A"), first as any),
    controller.editBooking(editRequest("EDIT-1", "Edit B"), second as any),
  ]);

  assert.deepEqual([first.statusCode, second.statusCode].sort(), [200, 409]);
  const stored = await Booking.findOne({ bookingId: "EDIT-1" }).lean();
  assert.equal(stored?.revision, 1);
  assert.ok(["Edit A", "Edit B"].includes(stored?.name || ""));
});

test("legacy starred bookings remain pinned and migrate when toggled", async () => {
  const created = await bookingFixture("PIN-LEGACY");
  await Booking.collection.updateOne(
    { _id: created._id },
    { $unset: { pinned: "" }, $set: { starred: true } },
  );

  const legacyBooking = await Booking.findOne({ bookingId: "PIN-LEGACY" }).lean();
  assert.equal(legacyBooking?.pinned, true);
  assert.equal("starred" in (legacyBooking || {}), false);

  const pinResponse = response();
  await controller.pinBooking(
    request({
      body: { pinned: false },
      params: { bookingId: "PIN-LEGACY" },
      url: "/bookings/pinBooking/PIN-LEGACY",
    }),
    pinResponse as any,
  );

  assert.equal(pinResponse.statusCode, 200);
  assert.equal(pinResponse.body.booking.pinned, false);
  const stored = await Booking.collection.findOne({ bookingId: "PIN-LEGACY" });
  assert.equal(stored?.pinned, false);
  assert.equal("starred" in (stored || {}), false);
});

test("master booking search matches extension channel booking IDs", async () => {
  const currentBooking = await bookingFixture("GROUNDING-BOOKING-ID");
  await Booking.collection.updateOne(
    { _id: currentBooking._id },
    {
      $push: {
        commercialSegments: {
          kind: "extension",
          from: new Date(`${localDate(1)}T00:00:00`),
          to: new Date(`${localDate(2)}T00:00:00`),
          platformId: "BOOK",
          channelBookingId: "BOOK-EXTENSION-98765",
          amount: 700,
          transactionId: new mongoose.Types.ObjectId().toString(),
          createdBy: "staff",
          createdAt: new Date(),
        },
      },
      $set: {
        checkOut: new Date(`${localDate(2)}T00:00:00`),
        "roomStays.0.to": new Date(`${localDate(2)}T00:00:00`),
      },
    } as any,
  );

  const searchResponse = response();
  await controller.getMasterBookings(
    request({
      method: "GET",
      query: {
        from: localDate(-1),
        to: localDate(3),
        bookingId: "extension-987",
      },
      url: "/bookings/getMasterBookings",
    }),
    searchResponse as any,
  );

  assert.equal(searchResponse.statusCode, 200);
  assert.deepEqual(
    searchResponse.body.bookings.map((booking: { bookingId: string }) =>
      booking.bookingId,
    ),
    ["GROUNDING-BOOKING-ID"],
  );
});

test("master search finds old bookings without a date range", async () => {
  const oldBooking = await bookingFixture("OLD-GLOBAL-BOOKING");
  oldBooking.name = "Anong Global Guest";
  oldBooking.checkIn = new Date(`${localDate(-180)}T00:00:00`);
  oldBooking.checkOut = new Date(`${localDate(-179)}T00:00:00`);
  oldBooking.roomStays[0].from = oldBooking.checkIn;
  oldBooking.roomStays[0].to = oldBooking.checkOut;
  await oldBooking.save();

  const nameResponse = response();
  await controller.getMasterBookings(
    request({
      method: "GET",
      query: { search: "global gue" },
      url: "/bookings/getMasterBookings",
    }),
    nameResponse as any,
  );

  assert.equal(nameResponse.statusCode, 200);
  assert.equal(nameResponse.body.scope, "all_dates");
  assert.deepEqual(
    nameResponse.body.bookings.map(
      (currentBooking: { bookingId: string }) => currentBooking.bookingId,
    ),
    ["OLD-GLOBAL-BOOKING"],
  );
  assert.equal("occupancy" in nameResponse.body, false);

  const shortSearchResponse = response();
  await controller.getMasterBookings(
    request({
      method: "GET",
      query: { search: "gl" },
      url: "/bookings/getMasterBookings",
    }),
    shortSearchResponse as any,
  );
  assert.equal(shortSearchResponse.statusCode, 400);
});

test("master bookings pagination returns stable non-overlapping pages", async () => {
  await Promise.all([
    bookingFixture("MASTER-PAGE-1"),
    bookingFixture("MASTER-PAGE-2"),
    bookingFixture("MASTER-PAGE-3"),
  ]);

  const fetchPage = async (page: number) => {
    const pageResponse = response();
    await controller.getMasterBookings(
      request({
        method: "GET",
        query: {
          from: localDate(-1),
          to: localDate(2),
          page,
          limit: 2,
        },
        url: "/bookings/getMasterBookings",
      }),
      pageResponse as any,
    );
    return pageResponse;
  };

  const firstPage = await fetchPage(1);
  const secondPage = await fetchPage(2);
  const firstPageIds = firstPage.body.bookings.map(
    (booking: { bookingId: string }) => booking.bookingId,
  );
  const secondPageIds = secondPage.body.bookings.map(
    (booking: { bookingId: string }) => booking.bookingId,
  );

  assert.equal(firstPage.statusCode, 200);
  assert.equal(secondPage.statusCode, 200);
  assert.equal(firstPageIds.length, 2);
  assert.equal(secondPageIds.length, 1);
  assert.equal(firstPage.body.pagination.hasMore, true);
  assert.equal(secondPage.body.pagination.hasMore, false);
  assert.equal(new Set([...firstPageIds, ...secondPageIds]).size, 3);
});

test("master check-in range uses Bangkok boundaries and combines filters before paging", async () => {
  const createBooking = async (
    bookingId: string,
    checkIn: string,
    { platformId = "WALK", name = "Synthetic Filter Guest" }: { platformId?: PlatformId; name?: string } = {},
  ) => {
    const start = new Date(checkIn);
    const end = new Date(start.getTime() + 2 * 86400000);
    return Booking.create({
      bookingId, name, platformId, status: "booked",
      checkIn: start, checkOut: end, nights: 2,
      roomStays: [{ roomIds: ["Window"], from: start, to: end }],
      transactions: [{ type: "roomCharge", paymentMethod: "Unpaid", amount: 500 }],
    });
  };
  await createBooking("SYNTHETIC-FILTER-OVERLAP", "2026-12-09T23:59:59.999+07:00");
  await createBooking("SYNTHETIC-FILTER-START", "2026-12-10T00:00:00+07:00");
  await createBooking("SYNTHETIC-FILTER-LAST", "2026-12-10T23:59:59.999+07:00");
  await createBooking("SYNTHETIC-FILTER-END", "2026-12-11T00:00:00+07:00");
  await createBooking("SYNTHETIC-FILTER-CHANNEL", "2026-12-10T12:00:00+07:00", { platformId: "BOOK" });
  await createBooking("SYNTHETIC-FILTER-NAME", "2026-12-10T12:00:00+07:00", { name: "Different Guest" });

  const search = async (query: Record<string, unknown>) => {
    const result = response();
    await controller.getMasterBookings(request({ method: "GET", query }), result as any);
    assert.equal(result.statusCode, 200);
    return result.body;
  };
  const range = { checkInFrom: "2026-12-10", checkInTo: "2026-12-10" };
  const criteria = { ...range, search: "filter gue", room: "Window", channel: "WALK", status: "booked", limit: 1 };
  const first = await search({ ...criteria, page: 1 });
  const second = await search({ ...criteria, page: 2 });
  assert.equal(first.scope, "range");
  assert.equal("hasPrevious" in first.pagination, false);
  assert.equal(first.pagination.hasMore, true);
  assert.equal(second.pagination.hasMore, false);
  assert.deepEqual(first.bookings.map((row: { bookingId: string }) => row.bookingId), ["SYNTHETIC-FILTER-START"]);
  assert.deepEqual(second.bookings.map((row: { bookingId: string }) => row.bookingId), ["SYNTHETIC-FILTER-LAST"]);

  const byId = await search({ ...range, search: "synthetic-filter-last" });
  assert.deepEqual(byId.bookings.map((row: { bookingId: string }) => row.bookingId), ["SYNTHETIC-FILTER-LAST"]);

  const overlapping = await search({ from: "2026-12-10", to: "2026-12-10", bookingId: "synthetic-filter-overlap" });
  assert.deepEqual(overlapping.bookings.map((row: { bookingId: string }) => row.bookingId), ["SYNTHETIC-FILTER-OVERLAP"]);
});

test("master check-in range rejects missing, reversed, impossible, and repeated dates", async () => {
  for (const query of [
    { checkInFrom: "2026-12-10" },
    { checkInFrom: "2026-12-11", checkInTo: "2026-12-10" },
    { checkInFrom: "2026-02-30", checkInTo: "2026-03-01" },
    { checkInFrom: ["2026-12-10", "2026-12-11"], checkInTo: "2026-12-12" },
  ]) {
    const result = response();
    await controller.getMasterBookings(request({ method: "GET", query }), result as any);
    assert.equal(result.statusCode, 400);
  }
});

test("stale edit cannot overwrite check-in or cancellation", async () => {
  await bookingFixture("CHECKIN-EDIT");
  await CashShift.create({
    businessDate: businessDateKey(),
    shiftNumber: 1,
    staffUsername: "admin",
    status: "open",
    openingMode: "counted",
    depositOpeningCash: 0,
    operatingOpeningCash: 0,
    depositExpectedCash: 0,
    operatingExpectedCash: 0,
    createdBy: "admin",
  });
  const missingDestinationResponse = response();
  await controller.checkIn(
    request({
      body: {
        expectedRevision: 0,
        deposit: 200,
        passportData: {
          namePrefix: "Ms",
          passportNo: "SYNTHETIC-ONLY",
          passportName: "Synthetic Guest",
          nationality: "US",
        },
      },
      params: { bookingId: "CHECKIN-EDIT" },
      method: "PUT",
      url: "/bookings/checkIn/CHECKIN-EDIT",
    }),
    missingDestinationResponse as any,
  );
  assert.equal(missingDestinationResponse.statusCode, 400);
  assert.equal(
    (await Booking.findOne({ bookingId: "CHECKIN-EDIT" }).lean())?.status,
    "booked",
  );
  const checkInResponse = response();
  await controller.checkIn(
    request({
      body: {
        expectedRevision: 0,
        deposit: 200,
        unpaidPayment: {
          paymentMethod: "Transfer",
          roundingAdjustment: 0,
        },
        passportData: {
          namePrefix: "Ms",
          passportNo: "SYNTHETIC-ONLY",
          passportName: "Synthetic Guest",
          nationality: "US",
          nextDestinationCountry: "LAO",
        },
      },
      params: { bookingId: "CHECKIN-EDIT" },
      method: "PUT",
      url: "/bookings/checkIn/CHECKIN-EDIT",
      key: "checkin-edit",
    }),
    checkInResponse as any,
  );
  assert.equal(
    checkInResponse.statusCode,
    200,
    JSON.stringify(checkInResponse.body),
  );

  const staleAfterCheckIn = response();
  await controller.editBooking(
    editRequest("CHECKIN-EDIT", "Stale check-in edit"),
    staleAfterCheckIn as any,
  );
  assert.equal(staleAfterCheckIn.statusCode, 409);
  const checkedIn = await Booking.findOne({ bookingId: "CHECKIN-EDIT" }).lean();
  assert.equal(checkedIn?.status, "checkedIn");
  assert.equal(checkedIn?.name, "Synthetic Guest");
  assert.equal(checkedIn?.passport?.nextDestinationCountry, "LAO");

  await bookingFixture("CANCEL-EDIT", "Window");
  const cancelResponse = response();
  await controller.cancelBooking(
    request({
      body: {
        expectedRevision: 0,
        reopenRoom: true,
        cancellationType: "no_payment_received",
      },
      params: { bookingId: "CANCEL-EDIT" },
      url: "/bookings/cancelBooking/CANCEL-EDIT",
      key: "cancel-edit",
    }),
    cancelResponse as any,
  );
  assert.equal(cancelResponse.statusCode, 200);

  const staleAfterCancel = response();
  await controller.editBooking(
    editRequest("CANCEL-EDIT", "Stale cancellation edit"),
    staleAfterCancel as any,
  );
  assert.equal(staleAfterCancel.statusCode, 409);
  const cancelled = await Booking.findOne({ bookingId: "CANCEL-EDIT" }).lean();
  assert.equal(cancelled?.status, "cancelled");
  assert.equal(cancelled?.name, "Synthetic Guest");
});

test("check-in reuses a deposit recorded on a legacy booked stay", async () => {
  const booking = await bookingFixture("LEGACY-DEPOSIT");
  booking.transactions.push({
    type: "deposit",
    paymentMethod: "Cash",
    amount: 300,
  } as any);
  booking.revision = 1;
  await booking.save();

  const checkInResponse = response();
  await controller.checkIn(
    request({
      body: {
        expectedRevision: 1,
        deposit: 200,
        unpaidPayment: {
          paymentMethod: "Transfer",
          roundingAdjustment: 0,
        },
        passportData: {
          namePrefix: "Ms",
          passportNo: "LEGACY-DEPOSIT-PASSPORT",
          passportName: "Synthetic Guest",
          nationality: "US",
          nextDestinationCountry: "LAO",
        },
      },
      params: { bookingId: "LEGACY-DEPOSIT" },
      method: "PUT",
      url: "/bookings/checkIn/LEGACY-DEPOSIT",
      key: "legacy-deposit-checkin",
    }),
    checkInResponse as any,
  );

  assert.equal(checkInResponse.statusCode, 200, JSON.stringify(checkInResponse.body));
  const stored = await Booking.findOne({ bookingId: "LEGACY-DEPOSIT" }).lean();
  assert.equal(stored?.status, "checkedIn");
  assert.equal(
    stored?.transactions.filter((transaction) => transaction.type === "deposit")
      .length,
    1,
  );
  assert.equal(
    stored?.transactions.find((transaction) => transaction.type === "deposit")
      ?.amount,
    300,
  );
});

test("staff can submit a refund above THB 2,000 for admin review", async () => {
  await Booking.create({
    revision: 0,
    name: "Large Refund Guest",
    bookingId: "STAFF-LARGE-REFUND",
    status: "booked" as const,
    platformId: "BOOK" as const,
    staffUsername: "staff",
    checkIn: new Date(`${localDate(1)}T00:00:00`),
    checkOut: new Date(`${localDate(2)}T00:00:00`),
    nights: 1,
    roomStays: [
      {
        roomIds: ["Balcony"],
        from: new Date(`${localDate(1)}T00:00:00`),
        to: new Date(`${localDate(2)}T00:00:00`),
      },
    ],
    transactions: [
      {
        type: "roomCharge" as const,
        paymentMethod: "Transfer" as const,
        amount: 2500,
        direction: "in" as const,
        createdBy: "staff",
        createdAt: new Date(),
      },
    ],
  });

  const cancelResponse = response();
  await controller.cancelBooking(
    request({
      body: {
        expectedRevision: 0,
        reopenRoom: true,
        cancellationType: "refundable",
      },
      params: { bookingId: "STAFF-LARGE-REFUND" },
      url: "/bookings/cancelBooking/STAFF-LARGE-REFUND",
      key: "staff-large-refund",
      admin: false,
    }),
    cancelResponse as any,
  );

  assert.equal(
    cancelResponse.statusCode,
    200,
    JSON.stringify(cancelResponse.body),
  );
  const stored = await Booking.findOne({
    bookingId: "STAFF-LARGE-REFUND",
  }).lean();
  const refund = stored?.transactions.find(
    (transaction) => transaction.type === "cancellationRefund",
  );
  assert.equal(stored?.status, "cancelled");
  assert.equal(refund?.amount, 2500);
  assert.equal(refund?.reviewStatus, "needs_review");
  assert.deepEqual(refund?.reviewFlags, ["refund", "large_refund"]);
});

test("automatic cancellation refund exhausts later focused refund entitlement", async () => {
  const created = await Booking.create({
    revision: 0,
    name: "Cancellation Entitlement Guest",
    bookingId: "CANCEL-ENTITLEMENT",
    status: "booked",
    platformId: "WALK",
    staffUsername: "admin",
    checkIn: new Date(`${localDate(1)}T00:00:00`),
    checkOut: new Date(`${localDate(2)}T00:00:00`),
    nights: 1,
    roomStays: [
      {
        roomIds: ["Balcony"],
        from: new Date(`${localDate(1)}T00:00:00`),
        to: new Date(`${localDate(2)}T00:00:00`),
      },
    ],
    transactions: [
      {
        type: "roomCharge",
        paymentMethod: "Transfer",
        amount: 1000,
        direction: "in",
        createdBy: "admin",
        createdAt: new Date(),
      },
    ],
  });
  const originalTransactionId = String(created.transactions[0]._id);
  const cancellationResponse = response();

  await controller.cancelBooking(
    request({
      body: {
        expectedRevision: 0,
        reopenRoom: true,
        cancellationType: "refundable",
      },
      params: { bookingId: "CANCEL-ENTITLEMENT" },
      url: "/bookings/cancelBooking/CANCEL-ENTITLEMENT",
      key: "cancel-entitlement",
    }),
    cancellationResponse as any,
  );

  assert.equal(cancellationResponse.statusCode, 200, JSON.stringify(cancellationResponse.body));
  const cancelled = await Booking.findOne({
    bookingId: "CANCEL-ENTITLEMENT",
  }).lean();
  const automaticRefund = cancelled?.transactions.find(
    (transaction) => transaction.type === "cancellationRefund",
  );
  assert.equal(automaticRefund?.amount, 1000);

  const focusedResponse = response();
  await recordFinancialAction(
    request({
      body: {
        expectedRevision: 1,
        action: "refund",
        amount: 1,
        paymentMethod: "Transfer",
        reason: "Second refund attempt",
        note: "Must be rejected after automatic refund",
        relatedTransactionId: originalTransactionId,
      },
      params: { bookingId: "CANCEL-ENTITLEMENT" },
      method: "POST",
      url: "/bookings/CANCEL-ENTITLEMENT/financial-actions",
      key: "refund-after-cancellation",
    }),
    focusedResponse as any,
  );

  assert.equal(focusedResponse.statusCode, 409);
  assert.equal(focusedResponse.body.error, "REFUND_EXCEEDS_AVAILABLE_BALANCE");
  assert.equal(focusedResponse.body.remainingRefundableAmount, 0);
});

test("legacy Resolve fallback cannot append an excess ordinary refund", async () => {
  const booking = await bookingFixture("RESOLVE-REFUND-ENTITLEMENT");
  booking.transactions[0].paymentMethod = "Transfer";
  booking.transactions[0].amount = 1000;
  booking.transactions[0].direction = "in";
  const originalTransactionId = String(booking.transactions[0]._id);
  booking.transactions.push({
    type: "roomRefund",
    paymentMethod: "Transfer",
    amount: 400,
    direction: "out",
    relatedTransactionId: originalTransactionId,
    createdBy: "admin",
    createdAt: new Date(),
  });
  await booking.save();
  const res = response();

  await controller.resolveBooking(
    request({
      body: {
        expectedRevision: 0,
        outcome: "cancelled_before_arrival",
        finalStatus: "cancelled",
        roomReleaseStatus: "released",
        reasonCode: "guest_request",
        note: "Legacy fallback entitlement check",
        transactions: [
          {
            type: "cancellationRefund",
            paymentMethod: "Transfer",
            amount: 601,
            direction: "out",
            relatedTransactionId: originalTransactionId,
          },
        ],
      },
      params: { bookingId: "RESOLVE-REFUND-ENTITLEMENT" },
      url: "/bookings/resolveBooking/RESOLVE-REFUND-ENTITLEMENT",
      key: "resolve-refund-entitlement",
    }),
    res as any,
  );

  assert.equal(res.statusCode, 409);
  assert.equal(res.body.error, "REFUND_EXCEEDS_AVAILABLE_BALANCE");
  assert.equal(res.body.remainingRefundableAmount, 600);
  const stored = await Booking.findById(booking._id).lean();
  assert.equal(stored?.revision, 0);
  assert.equal(stored?.transactions.length, 2);
});

test("add transaction rejects deposits before check-in", async () => {
  await bookingFixture("EARLY-DEPOSIT");
  const addDepositResponse = response();

  await controller.addTransaction(
    request({
      body: {
        transaction: {
          type: "deposit",
          paymentMethod: "Cash",
          amount: 200,
        },
      },
      params: { bookingId: "EARLY-DEPOSIT" },
      method: "POST",
      url: "/bookings/addTransaction/EARLY-DEPOSIT",
    }),
    addDepositResponse as any,
  );

  assert.equal(addDepositResponse.statusCode, 409);
  assert.equal(addDepositResponse.body.error, "DEPOSIT_REQUIRES_CHECK_IN");
  const stored = await Booking.findOne({ bookingId: "EARLY-DEPOSIT" }).lean();
  assert.equal(
    stored?.transactions.some((transaction) => transaction.type === "deposit"),
    false,
  );
});

test("an additional deposit must be paid in Cash", async () => {
  const booking = await bookingFixture("NON-CASH-DEPOSIT");
  booking.status = "checkedIn";
  await booking.save();

  const addDepositResponse = response();
  await controller.addTransaction(
    request({
      body: {
        transaction: {
          type: "deposit",
          paymentMethod: "Transfer",
          amount: 200,
        },
      },
      params: { bookingId: "NON-CASH-DEPOSIT" },
      method: "POST",
      url: "/bookings/addTransaction/NON-CASH-DEPOSIT",
      admin: false,
    }),
    addDepositResponse as any,
  );

  assert.equal(addDepositResponse.statusCode, 400);
  assert.equal(addDepositResponse.body.error, "DEPOSIT_REQUIRES_CASH");
  const stored = await Booking.findOne({ bookingId: "NON-CASH-DEPOSIT" }).lean();
  assert.equal(
    stored?.transactions.some((transaction) => transaction.type === "deposit"),
    false,
  );
});

test("early checkout persists only the explicit shortening and rejects invalid dates before settlement", async () => {
  const today = businessDateKey();
  for (const [id, release] of [["SYNTHETIC-KEEP", false], ["SYNTHETIC-SHORTEN", true]] as const) {
    const record = await bookingFixture(id);
    record.status = "checkedIn";
    record.checkIn = new Date(today + "T00:00:00+07:00");
    record.checkOut = new Date(record.checkIn.getTime() + 3 * 86400000);
    record.roomStays[0].from = record.checkIn;
    record.roomStays[0].to = record.checkOut;
    await record.save();
    const body = { expectedRevision: 0, releaseRemainingNights: release };
    const params = { bookingId: id };
    const invalid = response();
    await controller.checkOut(request({ params, body: { ...body, reservationEndDate: "2026-02-30" } }), invalid as any);
    assert.equal(invalid.body.error, "INVALID_RESERVATION_END_DATE");
    const incompatible = response();
    const incompatibleDate = release ? businessDateKey(new Date(record.checkIn.getTime() + 86400000)) : today;
    await controller.checkOut(request({ params, body: { ...body, reservationEndDate: incompatibleDate } }), incompatible as any);
    assert.equal(incompatible.statusCode, 400);
    assert.equal(incompatible.body.error, "INVALID_RESERVATION_END_DATE");
    const result = response();
    await controller.checkOut(request({ params, body, key: id }), result as any);
    assert.equal(result.statusCode, 200, JSON.stringify(result.body));
    const saved = await Booking.findOne({ bookingId: id }).lean();
    assert.equal(saved?.checkout?.reservationEndDate, release ? today : undefined);
    assert.equal(saved?.checkout?.roomReleaseStatus, release ? "released" : "blocked");
    assert.ok(saved?.checkout?.checkedOutAt);
  }
});

test("scheduled checkout cannot backdate the reservation end", async () => {
  const record = await bookingFixture("SYNTHETIC-SCHEDULED-CHECKOUT");
  record.status = "checkedIn";
  record.checkOut = new Date(businessDateKey() + "T00:00:00+07:00");
  record.checkIn = new Date(record.checkOut.getTime() - 86400000);
  record.roomStays[0].from = record.checkIn;
  record.roomStays[0].to = record.checkOut;
  await record.save();

  const result = response();
  await controller.checkOut(request({
    params: { bookingId: record.bookingId },
    body: {
      expectedRevision: 0,
      releaseRemainingNights: true,
      reservationEndDate: businessDateKey(record.checkIn),
    },
  }), result as any);

  assert.equal(result.statusCode, 400);
  assert.equal(result.body.error, "INVALID_RESERVATION_END_DATE");
  const saved = await Booking.findOne({ bookingId: record.bookingId }).lean();
  assert.equal(saved?.status, "checkedIn");
});

test("historical dashboard buckets use the saved coverage end and ignore a reversed checkout", async () => {
  const record = await bookingFixture("SYNTHETIC-HISTORICAL-COVERAGE");
  record.checkIn = new Date("2024-02-05T00:00:00Z");
  record.checkOut = new Date("2024-02-09T00:00:00Z");
  record.roomStays[0].from = record.checkIn;
  record.roomStays[0].to = record.checkOut;
  record.status = "checkedOut";
  record.checkout = {
    checkedOutAt: new Date("2024-02-05T12:00:00Z"), earlyCheckOut: true,
    roomReleaseStatus: "released", reservationEndDate: "2024-02-07",
    checkedOutByStaffUsername: "synthetic-staff", depositRefundAmount: 0, nightsEarly: 4,
  };
  await record.save();
  for (const [status, nights] of [["checkedOut", 2], ["checkedIn", 4]] as const) {
    await Booking.updateOne({ bookingId: record.bookingId }, { $set: { status } });
    const dashboard = response();
    await controller.getAdminDashboardStats(request({ query: { month: "2024-02", revenueRange: "mtd" } }), dashboard as any);
    assert.equal(dashboard.statusCode, 200);
    assert.equal(dashboard.body.occupancyRate, 2 * nights / (52 * 29));
    const sold = dashboard.body.revenueSeries.filter((day: { occupiedCapacity: number }) => day.occupiedCapacity > 0);
    assert.equal(sold.length, nights);
    assert.equal(sold[0].date, "2024-02-05");
  }
});

test("checkout requires full deposit return confirmation and bypasses cash shifts", async () => {
  const booking = await bookingFixture("STRICT-DEPOSIT-CHECKOUT");
  booking.status = "checkedIn";
  booking.transactions.push({
    type: "deposit",
    paymentMethod: "Cash",
    amount: 200,
    sourceAction: "CHECK_IN",
  });
  await booking.save();

  const additionalDeposit = response();
  await controller.addTransaction(
    request({
      body: {
        transaction: {
          type: "deposit",
          paymentMethod: "Cash",
          amount: 150,
        },
      },
      params: { bookingId: "STRICT-DEPOSIT-CHECKOUT" },
      method: "POST",
      url: "/bookings/addTransaction/STRICT-DEPOSIT-CHECKOUT",
      key: "strict-additional-deposit",
      admin: false,
    }),
    additionalDeposit as any,
  );
  assert.equal(
    additionalDeposit.statusCode,
    200,
    JSON.stringify(additionalDeposit.body),
  );

  const missingConfirmation = response();
  await controller.checkOut(
    request({
      body: { expectedRevision: 1, releaseRemainingNights: true },
      params: { bookingId: "STRICT-DEPOSIT-CHECKOUT" },
    }),
    missingConfirmation as any,
  );
  assert.equal(missingConfirmation.statusCode, 400);
  assert.equal(
    missingConfirmation.body.error,
    "DEPOSIT_RETURN_CONFIRMATION_REQUIRED",
  );

  const confirmed = response();
  await controller.checkOut(
    request({
      body: {
        expectedRevision: 1,
        depositReturned: true,
        releaseRemainingNights: true,
      },
      params: { bookingId: "STRICT-DEPOSIT-CHECKOUT" },
      key: "strict-deposit-checkout",
    }),
    confirmed as any,
  );
  assert.equal(confirmed.statusCode, 200, JSON.stringify(confirmed.body));
  const stored = await Booking.findOne({ bookingId: "STRICT-DEPOSIT-CHECKOUT" }).lean();
  const refund = stored?.transactions.find(
    (transaction) => transaction.type === "depositRefund",
  );
  assert.equal(
    stored?.transactions.filter((transaction) => transaction.type === "deposit")
      .length,
    2,
  );
  assert.equal(refund?.amount, 350);
  assert.equal(refund?.cashShiftId, undefined);
});

test("Resolve requires the same full deposit return confirmation", async () => {
  const booking = await bookingFixture("STRICT-DEPOSIT-RESOLVE");
  booking.status = "checkedIn";
  booking.transactions.push({
    type: "deposit",
    paymentMethod: "Cash",
    amount: 200,
    sourceAction: "CHECK_IN",
  });
  await booking.save();

  const baseBody = {
    expectedRevision: 0,
    outcome: "guest_left",
    finalStatus: "checkedOut",
    roomReleaseStatus: "released",
    reasonCode: "other",
    note: "Synthetic guest departure",
    transactions: [],
  };
  const missingConfirmation = response();
  await controller.resolveBooking(
    request({
      body: baseBody,
      params: { bookingId: "STRICT-DEPOSIT-RESOLVE" },
      url: "/bookings/resolveBooking/STRICT-DEPOSIT-RESOLVE",
    }),
    missingConfirmation as any,
  );
  assert.equal(missingConfirmation.statusCode, 400);
  assert.equal(
    missingConfirmation.body.error,
    "DEPOSIT_RETURN_CONFIRMATION_REQUIRED",
  );

  const confirmed = response();
  await controller.resolveBooking(
    request({
      body: { ...baseBody, depositReturned: true },
      params: { bookingId: "STRICT-DEPOSIT-RESOLVE" },
      url: "/bookings/resolveBooking/STRICT-DEPOSIT-RESOLVE",
      key: "strict-deposit-resolve",
    }),
    confirmed as any,
  );
  assert.equal(confirmed.statusCode, 200, JSON.stringify(confirmed.body));
  const stored = await Booking.findOne({ bookingId: "STRICT-DEPOSIT-RESOLVE" }).lean();
  assert.equal(stored?.status, "checkedOut");
  assert.equal(
    stored?.transactions.filter(
      (transaction) => transaction.type === "depositRefund",
    ).length,
    1,
  );
});

test("active staff can add a normal transaction after check-out", async () => {
  const booking = await bookingFixture("POST-CHECKOUT-TRANSACTION");
  booking.status = "checkedOut";
  booking.checkedInAt = new Date();
  await booking.save();

  const missingReasonResponse = response();
  await controller.addTransaction(
    request({
      body: {
        transaction: {
          type: "misc",
          paymentMethod: "Transfer",
          amount: 150,
        },
      },
      params: { bookingId: booking.bookingId },
      method: "POST",
      url: `/bookings/addTransaction/${booking.bookingId}`,
      admin: false,
    }),
    missingReasonResponse as any,
  );
  assert.equal(missingReasonResponse.statusCode, 400);
  assert.equal(missingReasonResponse.body.error, "MISC_REASON_REQUIRED");

  const addTransactionResponse = response();
  await controller.addTransaction(
    request({
      body: {
        transaction: {
          type: "misc",
          paymentMethod: "Transfer",
          amount: 150,
          note: "Airport transfer",
        },
      },
      params: { bookingId: booking.bookingId },
      method: "POST",
      url: `/bookings/addTransaction/${booking.bookingId}`,
      admin: false,
    }),
    addTransactionResponse as any,
  );

  assert.equal(
    addTransactionResponse.statusCode,
    200,
    JSON.stringify(addTransactionResponse.body),
  );
  const stored = await Booking.findOne({ bookingId: booking.bookingId }).lean();
  const addedTransaction = stored?.transactions.find(
    (transaction) =>
      transaction.type === "misc" && transaction.sourceAction === "ADD_TRANSACTION",
  );
  assert.equal(addedTransaction?.amount, 150);
  assert.equal(addedTransaction?.paymentMethod, "Transfer");
  assert.equal(addedTransaction?.createdBy, "staff");
  assert.equal(addedTransaction?.note, "Airport transfer");
});

test("Thai check-in requires a Thai title, Thai name and 13-digit national ID", async () => {
  await bookingFixture("THAI-CHECKIN");
  await CashShift.create({
    businessDate: businessDateKey(),
    shiftNumber: 1,
    staffUsername: "admin",
    status: "open",
    openingMode: "counted",
    depositOpeningCash: 0,
    operatingOpeningCash: 0,
    depositExpectedCash: 0,
    operatingExpectedCash: 0,
    createdBy: "admin",
  });

  const invalidIdentity = response();
  await controller.checkIn(
    request({
      body: {
        expectedRevision: 0,
        deposit: 200,
        passportData: {
          namePrefix: "Mr",
          passportNo: "1234",
          passportName: "สมชาย ใจดี",
          nationality: "TH",
          nextDestinationCountry: "THA",
        },
      },
      params: { bookingId: "THAI-CHECKIN" },
      method: "PUT",
      url: "/bookings/checkIn/THAI-CHECKIN",
    }),
    invalidIdentity as any,
  );
  assert.equal(invalidIdentity.statusCode, 400);

  const validIdentity = response();
  await controller.checkIn(
    request({
      body: {
        expectedRevision: 0,
        deposit: 200,
        unpaidPayment: {
          paymentMethod: "Transfer",
          roundingAdjustment: 0,
        },
        passportData: {
          namePrefix: "นาย",
          passportNo: "1234567890123",
          passportName: "สมชาย ใจดี",
          nationality: "TH",
          nextDestinationCountry: "THA",
        },
      },
      params: { bookingId: "THAI-CHECKIN" },
      method: "PUT",
      url: "/bookings/checkIn/THAI-CHECKIN",
      key: "thai-checkin",
    }),
    validIdentity as any,
  );

  assert.equal(validIdentity.statusCode, 200, JSON.stringify(validIdentity.body));
  const stored = await Booking.findOne({ bookingId: "THAI-CHECKIN" }).lean();
  assert.equal(stored?.passport?.namePrefix, "นาย");
  assert.equal(stored?.passport?.nationality, "TH");
});

test("cash check-in records a small rounding difference without changing the room charge", async () => {
  const booking = await bookingFixture("CASH-ROUNDING");
  booking.transactions[0].amount = 449.8;
  await booking.save();
  await CashShift.create({
    businessDate: businessDateKey(),
    shiftNumber: 1,
    staffUsername: "staff",
    status: "open",
    openingMode: "counted",
    depositOpeningCash: 0,
    operatingOpeningCash: 0,
    depositExpectedCash: 0,
    operatingExpectedCash: 0,
    createdBy: "staff",
  });

  const checkInResponse = response();
  await controller.checkIn(
    request({
      body: {
        expectedRevision: 0,
        deposit: 200,
        unpaidPayment: {
          paymentMethod: "Cash",
          roundingAdjustment: 0.2,
        },
        passportData: {
          namePrefix: "Ms",
          passportNo: "CASH-ROUNDING-PASSPORT",
          passportName: "Synthetic Guest",
          nationality: "US",
          nextDestinationCountry: "THA",
        },
      },
      params: { bookingId: "CASH-ROUNDING" },
      method: "PUT",
      url: "/bookings/checkIn/CASH-ROUNDING",
      key: "cash-rounding-checkin",
      admin: false,
    }),
    checkInResponse as any,
  );

  assert.equal(checkInResponse.statusCode, 200, JSON.stringify(checkInResponse.body));
  const stored = await Booking.findOne({ bookingId: "CASH-ROUNDING" }).lean();
  assert.equal(stored?.transactions[0].amount, 449.8);
  const rounding = stored?.transactions.find(
    (transaction) => transaction.reasonOfAdjustment === "rounding",
  );
  assert.equal(rounding?.type, "adjustment");
  assert.equal(rounding?.amount, 0.2);
  assert.equal(rounding?.paymentMethod, "Cash");
  assert.equal(rounding?.sourceAction, "CHECK_IN");
  assert.ok(rounding?.cashShiftId);
});

test("card and transfer check-ins reject rounding without changing the booking", async () => {
  for (const paymentMethod of ["Card", "Transfer"] as const) {
    const bookingId = `${paymentMethod.toUpperCase()}-ROUNDING`;
    await bookingFixture(bookingId);

    const checkInResponse = response();
    await controller.checkIn(
      request({
        body: {
          expectedRevision: 0,
          deposit: 200,
          unpaidPayment: { paymentMethod, roundingAdjustment: 0.2 },
          passportData: {
            namePrefix: "Ms",
            passportNo: `${bookingId}-PASSPORT`,
            passportName: "Synthetic Guest",
            nationality: "US",
            nextDestinationCountry: "THA",
          },
        },
        params: { bookingId },
        method: "PUT",
        url: `/bookings/checkIn/${bookingId}`,
        key: `${paymentMethod.toLowerCase()}-rounding-checkin`,
        admin: false,
      }),
      checkInResponse as any,
    );

    assert.equal(checkInResponse.statusCode, 400);
    assert.equal(checkInResponse.body.message, "ปรับเศษเงินได้เฉพาะการรับเงินสด");
    const storedBooking = await Booking.findOne({ bookingId }).lean();
    assert.equal(storedBooking?.status, "booked");
    assert.equal(storedBooking?.transactions.length, 1);
  }
});

test("only admin can historically onboard an expired stay without touching today's cash shift", async () => {
  const historicalBooking = await bookingFixture("HISTORICAL-CHECKIN");
  historicalBooking.checkIn = new Date(`${localDate(-3)}T00:00:00`);
  historicalBooking.checkOut = new Date(`${localDate(-1)}T00:00:00`);
  historicalBooking.roomStays[0].from = historicalBooking.checkIn;
  historicalBooking.roomStays[0].to = historicalBooking.checkOut;
  historicalBooking.transactions[0].paymentMethod = "Transfer";
  await historicalBooking.save();

  const payload = {
    expectedRevision: 0,
    deposit: 300,
    adminHistoricalCheckIn: true,
    passportData: {
      namePrefix: "Ms",
      passportNo: "HISTORICAL-PASSPORT",
      passportName: "Historical Guest",
      nationality: "US",
      nextDestinationCountry: "THA",
    },
  };

  const normalExpired = response();
  await controller.checkIn(
    request({
      body: { ...payload, adminHistoricalCheckIn: false },
      params: { bookingId: "HISTORICAL-CHECKIN" },
      method: "PUT",
      url: "/bookings/checkIn/HISTORICAL-CHECKIN",
    }),
    normalExpired as any,
  );
  assert.equal(normalExpired.statusCode, 409);

  const staffAttempt = response();
  await controller.checkIn(
    request({
      body: payload,
      params: { bookingId: "HISTORICAL-CHECKIN" },
      method: "PUT",
      url: "/bookings/checkIn/HISTORICAL-CHECKIN",
      admin: false,
    }),
    staffAttempt as any,
  );
  assert.equal(staffAttempt.statusCode, 403);
  assert.equal(staffAttempt.body.error, "ADMIN_REQUIRED");

  const adminAttempt = response();
  await controller.checkIn(
    request({
      body: payload,
      params: { bookingId: "HISTORICAL-CHECKIN" },
      method: "PUT",
      url: "/bookings/checkIn/HISTORICAL-CHECKIN",
      key: "historical-checkin",
    }),
    adminAttempt as any,
  );
  assert.equal(adminAttempt.statusCode, 200, JSON.stringify(adminAttempt.body));

  const stored = await Booking.findOne({ bookingId: "HISTORICAL-CHECKIN" })
    .select("+passport.passportHash")
    .lean();
  assert.equal(stored?.status, "checkedIn");
  assert.equal(stored?.checkInMode, "admin_historical_onboarding");
  assert.equal(
    new Date(stored?.checkedInAt || 0).getTime(),
    historicalBooking.checkIn.getTime(),
  );
  const deposit = stored?.transactions.find(
    (transaction) => transaction.type === "deposit",
  );
  assert.equal(deposit?.amount, 300);
  assert.equal(deposit?.cashShiftId, undefined);
  assert.equal(
    new Date(deposit?.createdAt || 0).getTime(),
    historicalBooking.checkIn.getTime(),
  );

  await CashShift.create({
    businessDate: businessDateKey(),
    shiftNumber: 1,
    staffUsername: "admin",
    status: "open",
    openingMode: "counted",
    depositOpeningCash: 300,
    operatingOpeningCash: 0,
    depositExpectedCash: 300,
    operatingExpectedCash: 0,
    createdBy: "admin",
  });
  const checkout = response();
  await controller.checkOut(
    request({
      body: {
        expectedRevision: 1,
        depositReturned: true,
        releaseRemainingNights: true,
      },
      params: { bookingId: "HISTORICAL-CHECKIN" },
      method: "PATCH",
      url: "/bookings/checkOut/HISTORICAL-CHECKIN",
      key: "historical-checkout",
    }),
    checkout as any,
  );
  assert.equal(checkout.statusCode, 200, JSON.stringify(checkout.body));
  assert.equal(checkout.body.booking.status, "checkedOut");
});

test("staff can late check in on checkout day and check out immediately", async () => {
  const lateBooking = await bookingFixture("CHECKOUT-DAY-CHECKIN");
  lateBooking.checkIn = new Date(`${localDate(-1)}T00:00:00`);
  lateBooking.checkOut = new Date(`${localDate()}T00:00:00`);
  lateBooking.roomStays[0].from = lateBooking.checkIn;
  lateBooking.roomStays[0].to = lateBooking.checkOut;
  lateBooking.transactions[0].paymentMethod = "Transfer";
  await lateBooking.save();

  const checkInResponse = response();
  await controller.checkIn(
    request({
      body: {
        expectedRevision: 0,
        deposit: 0,
        passportData: {
          namePrefix: "Mr",
          passportNo: "LATE-CHECKIN-PASSPORT",
          passportName: "Late Check In Guest",
          nationality: "US",
          nextDestinationCountry: "THA",
        },
      },
      params: { bookingId: "CHECKOUT-DAY-CHECKIN" },
      method: "PUT",
      url: "/bookings/checkIn/CHECKOUT-DAY-CHECKIN",
      key: "checkout-day-checkin",
      admin: false,
    }),
    checkInResponse as any,
  );

  assert.equal(
    checkInResponse.statusCode,
    200,
    JSON.stringify(checkInResponse.body),
  );
  assert.equal(checkInResponse.body.status, "checkedIn");

  const checkOutResponse = response();
  await controller.checkOut(
    request({
      body: {
        expectedRevision: 1,
        releaseRemainingNights: true,
      },
      params: { bookingId: "CHECKOUT-DAY-CHECKIN" },
      method: "PATCH",
      url: "/bookings/checkOut/CHECKOUT-DAY-CHECKIN",
      key: "checkout-day-checkout",
      admin: false,
    }),
    checkOutResponse as any,
  );

  assert.equal(
    checkOutResponse.statusCode,
    200,
    JSON.stringify(checkOutResponse.body),
  );
  assert.equal(checkOutResponse.body.booking.status, "checkedOut");
});

test("room move increments revision and blocks a stale general edit", async () => {
  await bookingFixture("MOVE-EDIT");
  const moveResponse = response();
  await controller.manageRoomStays(
    request({
      body: {
        expectedRevision: 0,
        roomStays: [
          { roomIds: ["Window"], from: localDate(), to: localDate(1) },
        ],
      },
      params: { bookingId: "MOVE-EDIT" },
      url: "/bookings/manageRoomStays/MOVE-EDIT",
    }),
    moveResponse as any,
  );
  assert.equal(moveResponse.statusCode, 200);

  const staleEdit = response();
  await controller.editBooking(
    editRequest("MOVE-EDIT", "Stale room edit"),
    staleEdit as any,
  );
  assert.equal(staleEdit.statusCode, 409);
  const stored = await Booking.findOne({ bookingId: "MOVE-EDIT" }).lean();
  assert.deepEqual(stored?.roomStays[0].roomIds, ["Window"]);
  assert.equal(stored?.revision, 1);
});

test("checked-in guests can move rooms from today without rewriting completed nights", async () => {
  const booking = await bookingFixture("CHECKED-IN-MOVE");
  booking.status = "checkedIn";
  booking.checkIn = new Date(`${localDate(-2)}T00:00:00`);
  booking.checkOut = new Date(`${localDate(1)}T00:00:00`);
  booking.nights = 3;
  booking.roomStays = [
    {
      roomIds: ["Balcony"],
      from: booking.checkIn,
      to: booking.checkOut,
    },
  ];
  await booking.save();

  const moveResponse = response();
  await controller.manageRoomStays(
    request({
      body: {
        expectedRevision: 0,
        roomStays: [
          {
            roomIds: ["Balcony"],
            from: localDate(-2),
            to: businessDateKey(),
          },
          {
            roomIds: ["Window"],
            from: businessDateKey(),
            to: localDate(1),
          },
        ],
      },
      params: { bookingId: "CHECKED-IN-MOVE" },
      url: "/bookings/manageRoomStays/CHECKED-IN-MOVE",
      admin: false,
    }),
    moveResponse as any,
  );

  assert.equal(moveResponse.statusCode, 200, JSON.stringify(moveResponse.body));
  assert.deepEqual(
    moveResponse.body.booking.roomStays.map((stay: any) => stay.roomIds),
    [["Balcony"], ["Window"]],
  );
});

test("checked-in room moves cannot rewrite completed nights", async () => {
  const booking = await bookingFixture("CHECKED-IN-HISTORY");
  booking.status = "checkedIn";
  booking.checkIn = new Date(`${localDate(-2)}T00:00:00`);
  booking.checkOut = new Date(`${localDate(1)}T00:00:00`);
  booking.nights = 3;
  booking.roomStays = [
    {
      roomIds: ["Balcony"],
      from: booking.checkIn,
      to: booking.checkOut,
    },
  ];
  await booking.save();

  const moveResponse = response();
  await controller.manageRoomStays(
    request({
      body: {
        expectedRevision: 0,
        roomStays: [
          {
            roomIds: ["Window"],
            from: localDate(-2),
            to: localDate(-1),
          },
          {
            roomIds: ["Balcony"],
            from: localDate(-1),
            to: localDate(1),
          },
        ],
      },
      params: { bookingId: "CHECKED-IN-HISTORY" },
      url: "/bookings/manageRoomStays/CHECKED-IN-HISTORY",
      admin: false,
    }),
    moveResponse as any,
  );

  assert.equal(moveResponse.statusCode, 409);
  assert.equal(moveResponse.body.error, "PAST_ROOM_STAYS_LOCKED");
  const stored = await Booking.findOne({
    bookingId: "CHECKED-IN-HISTORY",
  }).lean();
  assert.deepEqual(stored?.roomStays[0].roomIds, ["Balcony"]);
  assert.equal(stored?.revision, 0);
});

test("staff cannot rewrite completed nights on a booking still marked booked", async () => {
  const booking = await bookingFixture("LATE-BOOKED-HISTORY");
  booking.checkIn = new Date(`${localDate(-2)}T00:00:00`);
  booking.checkOut = new Date(`${localDate(1)}T00:00:00`);
  booking.nights = 3;
  booking.roomStays = [
    {
      roomIds: ["Balcony"],
      from: booking.checkIn,
      to: booking.checkOut,
    },
  ];
  await booking.save();

  const moveResponse = response();
  await controller.manageRoomStays(
    request({
      body: {
        expectedRevision: 0,
        roomStays: [
          {
            roomIds: ["Window"],
            from: localDate(-2),
            to: localDate(-1),
          },
          {
            roomIds: ["Balcony"],
            from: localDate(-1),
            to: localDate(1),
          },
        ],
      },
      params: { bookingId: "LATE-BOOKED-HISTORY" },
      url: "/bookings/manageRoomStays/LATE-BOOKED-HISTORY",
      admin: false,
    }),
    moveResponse as any,
  );

  assert.equal(moveResponse.statusCode, 409);
  assert.equal(moveResponse.body.error, "PAST_ROOM_STAYS_LOCKED");
});

test("admins can make an audited historical room correction", async () => {
  const booking = await bookingFixture("ADMIN-ROOM-HISTORY");
  booking.status = "checkedIn";
  booking.checkIn = new Date(`${localDate(-2)}T00:00:00`);
  booking.checkOut = new Date(`${localDate(1)}T00:00:00`);
  booking.nights = 3;
  booking.roomStays = [
    {
      roomIds: ["Balcony"],
      from: booking.checkIn,
      to: booking.checkOut,
    },
  ];
  await booking.save();

  const moveResponse = response();
  await controller.manageRoomStays(
    request({
      body: {
        expectedRevision: 0,
        historicalCorrectionReason:
          "Correct the recorded room after confirming the actual move",
        roomStays: [
          {
            roomIds: ["Window"],
            from: localDate(-2),
            to: localDate(-1),
          },
          {
            roomIds: ["Balcony"],
            from: localDate(-1),
            to: localDate(1),
          },
        ],
      },
      params: { bookingId: "ADMIN-ROOM-HISTORY" },
      url: "/bookings/manageRoomStays/ADMIN-ROOM-HISTORY",
      admin: true,
    }),
    moveResponse as any,
  );

  assert.equal(moveResponse.statusCode, 200, JSON.stringify(moveResponse.body));
  assert.deepEqual(
    moveResponse.body.booking.roomStays.map((stay: any) => stay.roomIds),
    [["Window"], ["Balcony"]],
  );
  await new Promise((resolve) => setTimeout(resolve, 20));
  const activity = await Activity.findOne({
    action: "MANAGE_ROOM_STAYS",
    bookingId: "ADMIN-ROOM-HISTORY",
  }).lean();
  assert.ok(activity);
  assert.equal(
    (activity?.details as any)?.summary?.historicalCorrectionReason,
    "Correct the recorded room after confirming the actual move",
  );
});

test("only admins can correct checked-out room history and the reason is audited", async () => {
  const booking = await bookingFixture("CLOSED-ROOM-HISTORY");
  booking.status = "checkedOut";
  booking.checkIn = new Date(`${localDate(-4)}T00:00:00`);
  booking.checkOut = new Date(`${localDate()}T00:00:00`);
  booking.nights = 4;
  booking.roomStays = [
    {
      roomIds: ["Balcony"],
      from: booking.checkIn,
      to: new Date(`${localDate(-2)}T00:00:00`),
    },
    {
      roomIds: ["Window"],
      from: new Date(`${localDate(-2)}T00:00:00`),
      to: booking.checkOut,
    },
  ];
  booking.transactions[0].paymentMethod = "Transfer";
  booking.transactions[0].amount = 2400;
  await booking.save();

  const correctedRoomStays = [
    {
      roomIds: ["Balcony"],
      from: localDate(-4),
      to: localDate(-3),
    },
    {
      roomIds: ["Window"],
      from: localDate(-3),
      to: localDate(),
    },
  ];
  const staffResponse = response();
  await controller.manageRoomStays(
    request({
      body: {
        expectedRevision: 0,
        historicalCorrectionReason: "Guest moved after the first night",
        roomStays: correctedRoomStays,
      },
      params: { bookingId: "CLOSED-ROOM-HISTORY" },
      url: "/bookings/manageRoomStays/CLOSED-ROOM-HISTORY",
      admin: false,
    }),
    staffResponse as any,
  );
  assert.equal(staffResponse.statusCode, 403);
  assert.equal(staffResponse.body.error, "ADMIN_APPROVAL_REQUIRED");

  const missingReasonResponse = response();
  await controller.manageRoomStays(
    request({
      body: {
        expectedRevision: 0,
        roomStays: correctedRoomStays,
      },
      params: { bookingId: "CLOSED-ROOM-HISTORY" },
      url: "/bookings/manageRoomStays/CLOSED-ROOM-HISTORY",
      admin: true,
    }),
    missingReasonResponse as any,
  );
  assert.equal(missingReasonResponse.statusCode, 400);
  assert.equal(
    missingReasonResponse.body.error,
    "HISTORICAL_ROOM_CORRECTION_REASON_REQUIRED",
  );

  const adminResponse = response();
  await controller.manageRoomStays(
    request({
      body: {
        expectedRevision: 0,
        historicalCorrectionReason: "Guest moved after the first night",
        roomStays: correctedRoomStays,
      },
      params: { bookingId: "CLOSED-ROOM-HISTORY" },
      url: "/bookings/manageRoomStays/CLOSED-ROOM-HISTORY",
      admin: true,
    }),
    adminResponse as any,
  );
  assert.equal(
    adminResponse.statusCode,
    200,
    JSON.stringify(adminResponse.body),
  );
  assert.equal(adminResponse.body.booking.status, "checkedOut");
  assert.deepEqual(
    adminResponse.body.booking.roomStays.map((stay: any) => ({
      roomIds: stay.roomIds,
      from: new Date(stay.from).toISOString().slice(0, 10),
      to: new Date(stay.to).toISOString().slice(0, 10),
    })),
    correctedRoomStays,
  );
  assert.equal(adminResponse.body.booking.transactions[0].amount, 2400);

  await new Promise((resolve) => setTimeout(resolve, 20));
  const activity = await Activity.findOne({
    action: "MANAGE_ROOM_STAYS",
    bookingId: "CLOSED-ROOM-HISTORY",
  }).lean();
  assert.equal(
    (activity?.details as any)?.summary?.historicalCorrectionReason,
    "Guest moved after the first night",
  );
  assert.equal((activity?.details as any)?.summary?.bookingStatus, "checkedOut");
});

test("admin void blocks active recorded payments and preserves history once corrected to zero", async () => {
  const booking = await bookingFixture("VOID-PAID");
  booking.transactions[0].paymentMethod = "Transfer";
  await booking.save();
  const paidTransactionId = String(booking.transactions[0]._id);

  const blockedVoidResponse = response();
  await controller.removeBooking(
    request({
      body: { expectedRevision: 0, reason: "synthetic duplicate booking" },
      params: { bookingId: "VOID-PAID" },
      method: "DELETE",
      url: "/bookings/removeBooking/VOID-PAID",
      key: "void-paid-blocked",
    }),
    blockedVoidResponse as any,
  );
  assert.equal(blockedVoidResponse.statusCode, 409);
  assert.equal(blockedVoidResponse.body.error, "BOOKING_HAS_RECORDED_PAYMENTS");
  assert.deepEqual(blockedVoidResponse.body.blockingTransactionIds, [
    paidTransactionId,
  ]);

  const correctionResponse = response();
  await correctTransaction(
    request({
      params: {
        bookingId: "VOID-PAID",
        transactionId: paidTransactionId,
      },
      body: {
        expectedRevision: 0,
        correctionType: "recorded_mistake",
        reasonCode: "incorrect_amount",
        note: "Duplicate booking entered in error",
        correctedAmount: 0,
        correctedPaymentMethod: "Transfer",
        correctedCategory: "roomCharge",
      },
      method: "POST",
      url: `/bookings/VOID-PAID/transactions/${paidTransactionId}/corrections`,
      key: "void-paid-zero-correction",
    }),
    correctionResponse as any,
  );
  assert.equal(correctionResponse.statusCode, 200);

  const voidResponse = response();
  await controller.removeBooking(
    request({
      body: { expectedRevision: 1, reason: "synthetic duplicate booking" },
      params: { bookingId: "VOID-PAID" },
      method: "DELETE",
      url: "/bookings/removeBooking/VOID-PAID",
      key: "void-paid",
    }),
    voidResponse as any,
  );
  assert.equal(voidResponse.statusCode, 200);

  const stored = await Booking.findOne({ bookingId: "VOID-PAID" }).lean();
  assert.equal(stored?.voided, true);
  assert.equal(stored?.status, "cancelled");
  assert.equal(stored?.voidedBy, "admin");
  assert.equal(stored?.voidReason, "synthetic duplicate booking");
  assert.equal(stored?.transactions.length, 1);
  assert.equal(stored?.transactions[0].amount, 500);
  assert.equal(stored?.transactionCorrections.length, 1);

  const calendarResponse = response();
  const now = new Date();
  await controller.getMonthCalendar(
    request({ query: { year: now.getFullYear(), month: now.getMonth() } }),
    calendarResponse as any,
  );
  assert.equal(calendarResponse.statusCode, 200);
  assert.equal(
    calendarResponse.body.some((room: any) =>
      room.bookings.some((item: any) => item.bookingId === "VOID-PAID"),
    ),
    false,
  );
});

test("historical voided bookings allow admin recorded_mistake corrections while blocking staff and charge_change", async () => {
  const booking = await bookingFixture("VOID-LEGACY-PAID");
  booking.transactions[0].paymentMethod = "Transfer";
  booking.voided = true;
  booking.status = "cancelled";
  await booking.save();
  const txId = String(booking.transactions[0]._id);

  const staffDenied = response();
  await correctTransaction(
    request({
      admin: false,
      params: { bookingId: "VOID-LEGACY-PAID", transactionId: txId },
      body: {
        expectedRevision: 0,
        correctionType: "recorded_mistake",
        reasonCode: "incorrect_amount",
        note: "Mistaken transfer entry",
        correctedAmount: 0,
        correctedPaymentMethod: "Transfer",
        correctedCategory: "roomCharge",
      },
      method: "POST",
      url: `/bookings/VOID-LEGACY-PAID/transactions/${txId}/corrections`,
      key: "void-legacy-staff",
    }),
    staffDenied as any,
  );
  assert.equal(staffDenied.statusCode, 409);
  assert.equal(staffDenied.body.error, "BOOKING_VOIDED");

  const chargeChangeDenied = response();
  await correctTransaction(
    request({
      params: { bookingId: "VOID-LEGACY-PAID", transactionId: txId },
      body: {
        expectedRevision: 0,
        correctionType: "charge_change",
        reasonCode: "manager_discount",
        note: "Attempted commercial change on voided booking",
        correctedAmount: 300,
        correctedPaymentMethod: "Transfer",
        correctedCategory: "roomCharge",
      },
      method: "POST",
      url: `/bookings/VOID-LEGACY-PAID/transactions/${txId}/corrections`,
      key: "void-legacy-charge-change",
    }),
    chargeChangeDenied as any,
  );
  assert.equal(chargeChangeDenied.statusCode, 409);
  assert.equal(chargeChangeDenied.body.error, "BOOKING_VOIDED");

  const adminMistakeAllowed = response();
  await correctTransaction(
    request({
      params: { bookingId: "VOID-LEGACY-PAID", transactionId: txId },
      body: {
        expectedRevision: 0,
        correctionType: "recorded_mistake",
        reasonCode: "incorrect_amount",
        note: "Admin correcting mistaken receipt on historical voided booking",
        correctedAmount: 0,
        correctedPaymentMethod: "Transfer",
        correctedCategory: "roomCharge",
      },
      method: "POST",
      url: `/bookings/VOID-LEGACY-PAID/transactions/${txId}/corrections`,
      key: "void-legacy-admin-ok",
    }),
    adminMistakeAllowed as any,
  );
  assert.equal(adminMistakeAllowed.statusCode, 200);
  assert.equal(adminMistakeAllowed.body.booking.transactionCorrections.length, 1);
});

test("calendar keeps blocked early-checkout nights and hides released nights", async () => {
  const checkedOutAt = new Date();
  const originalCheckOut = new Date(`${localDate(3)}T00:00:00`);
  const blockedBooking = await bookingFixture("EARLY-BLOCKED", "Balcony");
  const releasedBooking = await bookingFixture("EARLY-RELEASED", "Window");

  for (const [currentBooking, roomReleaseStatus] of [
    [blockedBooking, "blocked"],
    [releasedBooking, "released"],
  ] as const) {
    currentBooking.status = "checkedOut";
    currentBooking.checkOut = originalCheckOut;
    currentBooking.roomStays[0].to = originalCheckOut;
    currentBooking.checkout = {
      roomReleaseStatus,
      depositRefundAmount: 0,
      checkedOutAt,
      checkedOutByStaffUsername: "admin",
      earlyCheckOut: true,
      nightsEarly: 3,
      depositDisposition: "returned",
    };
    await currentBooking.save();
  }

  const calendarResponse = response();
  await controller.getMonthCalendar(
    request({
      method: "GET",
      query: {
        year: checkedOutAt.getFullYear(),
        month: checkedOutAt.getMonth(),
      },
      url: "/bookings/getMonthCalendar",
    }),
    calendarResponse as any,
  );

  assert.equal(calendarResponse.statusCode, 200);
  const calendarBooking = (roomId: string, bookingId: string) =>
    calendarResponse.body
      .find((room: any) => room.roomId === roomId)
      ?.bookings.find((item: any) => item.bookingId === bookingId);

  assert.equal(
    new Date(calendarBooking("Balcony", "EARLY-BLOCKED").to).getTime(),
    originalCheckOut.getTime(),
  );
  assert.equal(calendarBooking("Window", "EARLY-RELEASED"), undefined);
});

test("unknown room IDs are rejected and accepted bookings map to calendar inventory", async () => {
  const invalidResponse = response();
  await controller.newBooking(
    request({
      body: {
        booking: {
          name: "Invalid Room Guest",
          bookingId: "INVALID-ROOM",
          checkIn: localDate(),
          checkOut: localDate(1),
          platformId: "WALK",
          roomIds: ["Not A Real Room"],
          paymentMethod: "Transfer",
          price: 500,
        },
      },
      method: "POST",
      url: "/bookings/newBooking",
    }),
    invalidResponse as any,
    (() => undefined) as any,
  );
  assert.equal(invalidResponse.statusCode, 400);
  assert.equal(invalidResponse.body.error, "INVALID_ROOM_ID");
  assert.equal(await Booking.countDocuments({ bookingId: "INVALID-ROOM" }), 0);

  await bookingFixture("INVALID-MOVE");
  const invalidMoveResponse = response();
  await controller.manageRoomStays(
    request({
      body: {
        expectedRevision: 0,
        roomStays: [
          {
            roomIds: ["Not A Real Room"],
            from: localDate(),
            to: localDate(1),
          },
        ],
      },
      params: { bookingId: "INVALID-MOVE" },
      url: "/bookings/manageRoomStays/INVALID-MOVE",
    }),
    invalidMoveResponse as any,
  );
  assert.equal(invalidMoveResponse.statusCode, 400);
  assert.equal(invalidMoveResponse.body.error, "INVALID_ROOM_ID");
  const unchangedMove = await Booking.findOne({
    bookingId: "INVALID-MOVE",
  }).lean();
  assert.deepEqual(unchangedMove?.roomStays[0].roomIds, ["Balcony"]);

  const validResponse = response();
  await controller.newBooking(
    request({
      body: {
        booking: {
          name: "Valid Room Guest",
          bookingId: "VALID-ROOM",
          checkIn: localDate(),
          checkOut: localDate(1),
          platformId: "WALK",
          roomIds: ["Window"],
          paymentMethod: "Transfer",
          price: 500,
        },
      },
      method: "POST",
      url: "/bookings/newBooking",
    }),
    validResponse as any,
    (() => undefined) as any,
  );
  assert.equal(validResponse.statusCode, 201);

  const calendarResponse = response();
  const now = new Date();
  await controller.getMonthCalendar(
    request({ query: { year: now.getFullYear(), month: now.getMonth() } }),
    calendarResponse as any,
  );
  const acceptedRoom = calendarResponse.body.find(
    (room: any) => room.roomId === "Window",
  );
  assert.ok(acceptedRoom);
  assert.ok(
    acceptedRoom.bookings.some((item: any) => item.bookingId === "VALID-ROOM"),
  );
});

test("new booking ignores cancelled released stays but blocks cancelled held stays", async () => {
  const releasedBooking = await bookingFixture("CANCELLED-RELEASED", "Window");
  releasedBooking.status = "cancelled";
  releasedBooking.cancellation = {
    cancellationType: "no_payment_received",
    roomReleaseStatus: "released",
    refundAmount: 0,
    keptAmount: 0,
    cancelledAt: new Date(),
    cancelledByStaffUsername: "admin",
  };
  await releasedBooking.save();

  const releasedResponse = response();
  await controller.newBooking(
    request({
      body: {
        booking: {
          name: "Replacement Guest",
          bookingId: "REPLACEMENT-RELEASED",
          checkIn: localDate(),
          checkOut: localDate(1),
          platformId: "WALK",
          roomIds: ["Window"],
          paymentMethod: "Transfer",
          price: 500,
        },
      },
      method: "POST",
      url: "/bookings/newBooking",
    }),
    releasedResponse as any,
    (() => undefined) as any,
  );
  assert.equal(
    releasedResponse.statusCode,
    201,
    JSON.stringify(releasedResponse.body),
  );

  const blockedBooking = await bookingFixture("CANCELLED-BLOCKED", "Balcony");
  blockedBooking.status = "cancelled";
  blockedBooking.cancellation = {
    cancellationType: "no_payment_received",
    roomReleaseStatus: "blocked",
    refundAmount: 0,
    keptAmount: 0,
    cancelledAt: new Date(),
    cancelledByStaffUsername: "admin",
  };
  await blockedBooking.save();

  const blockedResponse = response();
  await controller.newBooking(
    request({
      body: {
        booking: {
          name: "Blocked Replacement Guest",
          bookingId: "REPLACEMENT-BLOCKED",
          checkIn: localDate(),
          checkOut: localDate(1),
          platformId: "WALK",
          roomIds: ["Balcony"],
          paymentMethod: "Transfer",
          price: 500,
        },
      },
      method: "POST",
      url: "/bookings/newBooking",
    }),
    blockedResponse as any,
    (() => undefined) as any,
  );
  assert.equal(blockedResponse.statusCode, 409);
  assert.equal(
    await Booking.countDocuments({ bookingId: "REPLACEMENT-BLOCKED" }),
    0,
  );
});

test("Walk-In advance payment accepts a percentage or amount and is retained on cancellation", async () => {
  const createAdvanceBooking = async (
    bookingId: string,
    roomId: string,
    advancePayment: Record<string, unknown> = {
      enabled: true,
      paymentMethod: "Transfer",
      calculationMode: "percentage",
      percentage: 35,
    },
  ) => {
    const createResponse = response();
    await controller.newBooking(
      request({
        body: {
          booking: {
            name: "Advance Payment Guest",
            bookingId,
            checkIn: localDate(),
            checkOut: localDate(1),
            platformId: "WALK",
            roomIds: [roomId],
            paymentMethod: "Transfer",
            price: 1001,
            advancePayment,
          },
        },
        method: "POST",
        url: "/bookings/newBooking",
      }),
      createResponse as any,
      (() => undefined) as any,
    );
    assert.equal(createResponse.statusCode, 201, JSON.stringify(createResponse.body));
    return createResponse.body.booking;
  };

  const bookingForCheckIn = await createAdvanceBooking(
    "ADVANCE-CHECK-IN",
    "Window",
  );
  assert.equal(bookingForCheckIn.advancePayment.percentage, 35);
  assert.equal(bookingForCheckIn.advancePayment.amount, 350.35);
  assert.equal(
    bookingForCheckIn.transactions.find(
      (transaction: any) => transaction.type === "roomCharge",
    )?.paymentMethod,
    "Unpaid",
  );
  assert.equal(
    bookingForCheckIn.transactions.find(
      (transaction: any) =>
        transaction.type === "settlementCharge" &&
        transaction.sourceAction === "NEW_BOOKING",
    )?.amount,
    350.35,
  );

  const checkInResponse = response();
  await controller.checkIn(
    request({
      body: {
        expectedRevision: 0,
        deposit: 0,
        passportData: {
          namePrefix: "Mr",
          passportNo: "ADVANCE-PASSPORT",
          passportName: "ADVANCE PAYMENT GUEST",
          nationality: "US",
          nextDestinationCountry: "LAO",
        },
        unpaidPayment: {
          paymentMethod: "Transfer",
          roundingAdjustment: 0,
        },
      },
      params: { bookingId: "ADVANCE-CHECK-IN" },
      method: "PUT",
      url: "/bookings/checkIn/ADVANCE-CHECK-IN",
    }),
    checkInResponse as any,
  );
  assert.equal(checkInResponse.statusCode, 200, JSON.stringify(checkInResponse.body));
  const checkedIn = await Booking.findOne({
    bookingId: "ADVANCE-CHECK-IN",
  }).lean();
  assert.deepEqual(
    checkedIn?.transactions
      .filter((transaction) => transaction.type === "settlementCharge")
      .map((transaction) => transaction.amount),
    [350.35, 650.65],
  );

  const bookingForCancellation = await createAdvanceBooking(
    "ADVANCE-CANCEL",
    "Balcony",
    {
      enabled: true,
      paymentMethod: "Transfer",
      calculationMode: "amount",
      amount: 333.33,
    },
  );
  assert.equal(bookingForCancellation.advancePayment.calculationMode, "amount");
  assert.equal(bookingForCancellation.advancePayment.amount, 333.33);
  const cancelResponse = response();
  await controller.cancelBooking(
    request({
      body: {
        expectedRevision: 0,
        cancellationType: "refundable",
        reopenRoom: true,
      },
      params: { bookingId: "ADVANCE-CANCEL" },
      url: "/bookings/cancelBooking/ADVANCE-CANCEL",
    }),
    cancelResponse as any,
  );
  assert.equal(cancelResponse.statusCode, 200, JSON.stringify(cancelResponse.body));

  const cancelled = await Booking.findOne({
    bookingId: "ADVANCE-CANCEL",
  }).lean();
  assert.equal(cancelled?.status, "cancelled");
  assert.equal(cancelled?.cancellation?.cancellationType, "non_refundable");
  assert.equal(cancelled?.cancellation?.refundAmount, 0);
  assert.equal(cancelled?.cancellation?.keptAmount, 333.33);
  assert.equal(
    cancelled?.transactions.find(
      (transaction) => transaction.type === "roomChargeWriteOff",
    )?.amount,
    667.67,
  );
  assert.equal(
    cancelled?.transactions.some(
      (transaction) => transaction.type === "cancellationRefund",
    ),
    false,
  );
});

test("Planning notes guard simultaneous writers without invalidating room moves", async () => {
  const bookingId = "NOTE-SYNTHETIC";
  await bookingFixture(bookingId);
  const write = async (note: string, expectedNote = "") => {
    const res = response();
    await controller.updateBookingNote(request({
      params: { bookingId }, body: { note, expectedNote }, admin: false,
    }), res as any);
    return res;
  };
  const results = await Promise.all([write("First"), write("Second")]);
  assert.deepEqual(results.map(item => item.statusCode).sort(), [200, 409]);
  const winner = results.find(item => item.statusCode === 200)!.body.booking;
  assert.equal(winner.revision, 0);
  assert.equal(winner.noteUpdatedBy, "staff");
  assert.ok(winner.noteUpdatedAt);
  assert.equal(results.find(item => item.statusCode === 409)!.body.latest.note, winner.note);

  const stale = editRequest(bookingId, "Changed");
  stale.body.expectedNote = "";
  const edited = response();
  await controller.editBooking(stale, edited as any);
  assert.equal(edited.statusCode, 409);

  const calendar = response();
  await controller.getMonthCalendar(request({ query: { notes: "1", peek: "1" } }), calendar as any);
  const bars = calendar.body.flatMap((room: any) => room.bookings);
  assert.equal(bars.filter((bar: any) => bar.details).length, 1);
  assert.equal(bars[0].details.note, winner.note);
  assert.equal(bars[0].peek.charge, 500);
  assert.equal(bars[0].peek.outstanding, 500);
  assert.equal(bars[0].peek.nights, 1);
  assert.equal(bars[0].peek.guestCredit, 0);
  assert.equal(bars[0].transactions, undefined);

  const pin = async () => {
    const res = response();
    await controller.pinBooking(request({
      params: { bookingId }, body: { expectedPinned: false, pinned: true },
    }), res as any);
    return res.statusCode;
  };
  assert.equal(await pin(), 200);
  assert.equal(await pin(), 409);
  const cleared = await write("", winner.note);
  assert.equal(cleared.body.booking.note, "");
  assert.equal(cleared.body.booking.pinned, true);
  assert.equal(cleared.body.booking.revision, 0);
});

test("Master combines stay nights, repeated filters, literal notes, balances and exact totals", async () => {
  const date = (day: number) => new Date(`2036-04-${day}T00:00:00Z`);
  const fixtures = Array.from({ length: 6 }, (_, i) => ({
    bookingId: "SYNTHETIC-MASTER-" + i, name: "Synthetic Master " + i,
    checkIn: date(10), checkOut: date(14), nights: 4,
    status: i === 5 ? "cancelled" : i === 4 ? "checkedIn" : "booked",
    platformId: i === 4 ? "HOST" : "WALK",
    note: i === 3 ? "other" : "Synthetic [A]",
    roomStays: [
      { roomIds: ["Window"], from: date(10), to: date(12) },
      { roomIds: ["Balcony"], from: date(12), to: date(14) },
    ],
    transactions: [
      { type: "roomCharge", paymentMethod: i === 0 ? "Cash" : "Unpaid", amount: 500 },
      { type: "deposit", paymentMethod: "Cash", amount: 500 },
      { type: "settlementCharge", paymentMethod: "Cash", relatedTransactionType: "roomCharge", amount: i === 1 ? 500 : 100 },
    ],
  }));
  await Booking.collection.insertMany(fixtures as any);
  const run = async (query: Record<string, unknown>) => {
    const result = response();
    await controller.getMasterBookings(request({ method: "GET", query: {
      includeTotal: "1", allDates: "1", ...query,
    } }), result as any);
    assert.equal(result.statusCode, 200);
    return result.body;
  };
  const filter = { searchScope: "note", search: "[a]", status: ["booked", "checkedIn"],
    channel: ["HOST", "WALK"], room: ["Balcony", "Window"], payment: "unpaid", limit: 1 };
  const first = await run(filter);
  assert.equal(first.pagination.total, 2);
  assert.equal(first.pagination.hasMore, true);
  const second = await run({ ...filter, page: 2 });
  assert.notEqual(first.bookings[0].bookingId, second.bookings[0].bookingId);
  assert.equal(second.pagination.hasMore, false);
  assert.equal((await run({ ...filter, payment: "paid" })).pagination.total, 2);
  const day = { dateMode: "stay", checkInFrom: "2036-04-12", checkInTo: "2036-04-12" };
  assert.equal((await run({ ...day, room: "Window" })).pagination.total, 0);
  assert.equal((await run({ ...day, room: "Balcony" })).pagination.total, 5);
  const last = { ...day, checkInFrom: "2036-04-14", checkInTo: "2036-04-14" };
  assert.equal((await run(last)).pagination.total, 0);
  assert.equal((await run({ ...last, dateMode: "checkOut" })).pagination.total, 6);
  const jump = await run({ allDates: "0", anchor: "2036-04-12", jump: "1", payment: "unpaid" });
  assert.equal(jump.pagination.hasPrevious, true);
  assert.equal(jump.pagination.total, 3);
  assert.equal(jump.bookings.length, 0);

  const prior = await run({ allDates: "0", jump: "1", anchor: "2036-04-12",
    direction: "backward", payment: "unpaid" });
  assert.equal(prior.bookings.length, 3);
  assert.equal(prior.pagination.total, undefined);

  const transactionId = new mongoose.Types.ObjectId();
  await Booking.collection.insertMany([{
    ...fixtures[2], _id: new mongoose.Types.ObjectId(), bookingId: "SYNTHETIC-CORRECTED", note: "Correction example",
    transactions: [{ _id: transactionId, type: "roomCharge", paymentMethod: "Unpaid", amount: 500 }],
    transactionCorrections: [{ targetTransactionId: String(transactionId),
      correctedAt: date(11), after: { type: "roomCharge", amount: 500, paymentMethod: "Cash" } }],
  }, {
    ...fixtures[2], _id: new mongoose.Types.ObjectId(), bookingId: "SYNTHETIC-WRITTEN-OFF", note: "Correction example",
    transactions: [...fixtures[2].transactions,
      { type: "roomChargeWriteOff", relatedTransactionType: "roomCharge", amount: 400 }],
  }, {
    ...fixtures[2], _id: new mongoose.Types.ObjectId(), bookingId: "SYNTHETIC-EARLY", status: "checkedOut",
    checkout: { earlyCheckOut: true, reservationEndDate: "2036-04-12" },
    commercialSegments: [{ kind: "original", from: date(10), to: date(14), platformId: "WALK" }],
  }] as any);
  const corrected = { searchScope: "note", search: "Correction example" };
  assert.deepEqual((await run({ ...corrected, payment: "paid" })).bookings.map(
    (item: { bookingId: string }) => item.bookingId), ["SYNTHETIC-CORRECTED"]);
  assert.equal((await run({ ...corrected, payment: "unpaid" })).pagination.total, 0);
  assert.equal((await run({ ...day, status: "checkedOut" })).pagination.total, 0);
  const early = { ...day, searchScope: "note", search: "Synthetic [A]", status: "checkedOut" };
  assert.equal((await run({ ...early, checkInFrom: "2036-04-11", room: "Window" })).pagination.total, 1);
  assert.equal((await run({ ...early, checkInFrom: "2036-04-11", room: "Balcony" })).pagination.total, 0);
  await Booking.collection.updateOne({ bookingId: "SYNTHETIC-EARLY" }, { $set: { status: "checkedIn" } });
  // Undo retains the checkout audit but restores the full stay.
  assert.equal((await run({ ...early, status: "checkedIn", room: "Balcony" })).pagination.total, 2);
  await Booking.collection.updateOne({ bookingId: "SYNTHETIC-EARLY" }, {
    $set: { status: "checkedOut" }, $unset: { "checkout.reservationEndDate": "" },
  });
  assert.equal((await run(early)).pagination.total, 1);
});

test("Master payment paging resumes through ties in both directions and keeps legacy page offsets", async () => {
  const rows = Array.from({ length: 30 }, (_, i) => ({
    bookingId: "SYNTHETIC-PAGE-" + i, name: "Synthetic " + (i % 2),
    checkIn: new Date(Date.UTC(2036, 3, 10 + Math.floor(i / 6))),
    checkOut: new Date(Date.UTC(2036, 3, 16)), status: "booked", note: "Synthetic",
    transactions: [{ type: "roomCharge", paymentMethod: i % 3 ? "Unpaid" : "Cash", amount: 100 }],
  }));
  await Booking.collection.insertMany(rows as any);
  const run = async (query: Record<string, unknown>) => {
    const res = response();
    await controller.getMasterBookings(request({ method: "GET", query: {
      payment: "unpaid", limit: "3", ...query,
    } }), res as any);
    assert.equal(res.statusCode, 200);
    return res.body;
  };
  const keys = (result: any) => result.bookings.map((row: { bookingId: string }) => row.bookingId);
  for (const criteria of [
    { allDates: "1" },
    { allDates: "1", searchScope: "note", search: "Synthetic", payment: "paid" },
    { jump: "1", anchor: "2036-04-13", direction: "backward" },
    { jump: "1", anchor: "2036-04-13", direction: "forward" },
  ]) {
    const expected = keys(await run({ ...criteria, limit: "50" }));
    const seen: string[] = [];
    let after: string | undefined;
    for (let page = 1; page <= 10; page++) {
      const result = await run({ ...criteria, page, after });
      assert.deepEqual(keys(result), keys(await run({ ...criteria, page })));
      seen.push(...keys(result));
      after = result.pagination.nextAfter;
      assert.equal(Boolean(after), result.pagination.hasMore);
      if (!after) break;
    }
    assert.deepEqual(seen, expected);
  }
  const first = await run({ allDates: "1" });
  const after = first.pagination.nextAfter;
  await Booking.collection.deleteOne({ bookingId: keys(first)[2] });
  const changed = response();
  await controller.getMasterBookings(request({ method: "GET", query: {
    payment: "unpaid", allDates: "1", page: 2, limit: 3, after,
  } }), changed as any);
  assert.equal(changed.statusCode, 409);
  assert.equal(changed.body.code, "MASTER_PAGE_CHANGED");
});

test("Master restarts after staff settle the 75th of 76 unpaid bookings", async () => {
  await Booking.collection.insertMany(Array.from({ length: 76 }, (_, i) => ({
    bookingId: "SYNTHETIC-SETTLE-" + i, name: "Synthetic " + String(i).padStart(2, "0"),
    checkIn: new Date("2036-04-10"), checkOut: new Date("2036-04-11"),
    revision: 0, status: "booked",
    transactions: [{ type: "roomCharge", paymentMethod: "Unpaid", amount: 100 }],
  })) as any);
  const read = async (after?: string) => {
    const res = response();
    await controller.getMasterBookings(request({ method: "GET", query: {
      payment: "unpaid", allDates: "1", limit: "75", page: after ? "2" : "1", after,
    } }), res as any);
    return res;
  };
  const first = await read();
  assert.equal(first.body.bookings[74].bookingId, "SYNTHETIC-SETTLE-74");
  await Booking.collection.updateOne({ bookingId: "SYNTHETIC-SETTLE-74" }, {
    $set: { "transactions.0.paymentMethod": "Cash" }, $inc: { revision: 1 },
  });
  const stale = await read(first.body.pagination.nextAfter);
  assert.equal(stale.statusCode, 409);
  assert.equal(stale.body.code, "MASTER_PAGE_CHANGED");
  const refreshed = await read();
  assert.equal(refreshed.body.bookings.length, 75);
  assert.equal(refreshed.body.bookings[74].bookingId, "SYNTHETIC-SETTLE-75");
});
