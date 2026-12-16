import { previewRoomSwap, saveRoomSwap } from "../src/controller/roomSwaps";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import Activity from "../src/models/activity";
import Booking from "../src/models/booking";
import RoomBlock, { HOUSE_USE_ROOM_BLOCK_REASON } from "../src/models/roomBlock";
import RoomMutationLock from "../src/models/roomMutationLock";
import { createRoomBlock, releaseRoomBlock } from "../src/controller/roomBlocks";
import { readFileSync } from "node:fs";
import path from "node:path";
import { runInNewContext } from "node:vm";
import { transpileModule, ModuleKind } from "typescript";

type BookingController = typeof import("../src/controller/booking");

const response = () =>
  ({
    statusCode: 200,
    body: undefined as any,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: any) {
      this.body = body;
      return this;
    },
  }) as any;

const request = ({
  body = {},
  params = {},
  query = {},
  method = "POST",
  url = "/bookings/room-blocks",
}: {
  body?: Record<string, unknown>;
  params?: Record<string, string>;
  query?: Record<string, unknown>;
  method?: string;
  url?: string;
} = {}) =>
  ({
    body,
    params,
    query,
    method,
    originalUrl: url,
    user: { userId: "staff-id", username: "frontdesk", admin: false },
    get: () => undefined,
  }) as any;

const localDate = (offsetDays = 0) => {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + offsetDays);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
};

const bookingBody = (bookingId: string, roomId: string, from: string, to: string) => ({
  booking: {
    name: "Room block test guest",
    bookingId,
    checkIn: from,
    checkOut: to,
    platformId: "WALK",
    roomIds: [roomId],
    paymentMethod: "Unpaid",
    price: 500,
  },
});

let replicaSet: MongoMemoryReplSet;
let bookingController: BookingController;

before(async () => {
  replicaSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replicaSet.getUri(), { dbName: "hostelflow_room_blocks" });
  await Promise.all([
    Activity.syncIndexes(),
    Booking.syncIndexes(),
    RoomBlock.syncIndexes(),
    RoomMutationLock.syncIndexes(),
  ]);
  bookingController = require("../src/controller/booking");
});

beforeEach(async () => {
  await Promise.all([
    Activity.deleteMany({}),
    Booking.deleteMany({}),
    RoomBlock.deleteMany({}),
    RoomMutationLock.deleteMany({}),
  ]);
});

after(async () => {
  await new Promise((resolve) => setTimeout(resolve, 50));
  await mongoose.disconnect();
  await replicaSet.stop();
});

test("room blocks validate input and reject booking overlaps", async () => {
  const invalid = response();
  await createRoomBlock(
    request({ body: { roomId: "Balcony", from: localDate(), to: localDate(1), reason: "" } }),
    invalid,
  );
  assert.equal(invalid.statusCode, 400);

  await Booking.create({
    revision: 0,
    name: "Existing guest",
    bookingId: "EXISTING-BLOCK-CONFLICT",
    status: "booked",
    platformId: "WALK",
    staffUsername: "frontdesk",
    checkIn: new Date(`${localDate()}T00:00:00`),
    checkOut: new Date(`${localDate(2)}T00:00:00`),
    nights: 2,
    roomStays: [{ roomIds: ["Balcony"], from: localDate(), to: localDate(2) }],
    transactions: [{ type: "roomCharge", paymentMethod: "Unpaid", amount: 500 }],
  });

  const conflict = response();
  await createRoomBlock(
    request({
      body: { roomId: "Balcony", from: localDate(1), to: localDate(3), reason: "ซ่อมเตียง" },
    }),
    conflict,
  );
  assert.equal(conflict.statusCode, 409);
  assert.equal(await RoomBlock.countDocuments(), 0);
});

test("room block saves match availability next to bookings stored at either midnight", async () => {
  const [previousNight, checkIn, checkOut, nextNight] = [4, 5, 6, 7].map(localDate);
  for (const [roomId, offset] of [["Pottery 1", "Z"], ["Pottery 2", "+07:00"]]) {
    const from = new Date(`${checkIn}T00:00:00${offset}`);
    const to = new Date(`${checkOut}T00:00:00${offset}`);
    await Booking.create({
      revision: 0,
      name: "Synthetic block boundary test",
      bookingId: `SYNTHETIC-BLOCK-BOUNDARY-${offset}`,
      status: "booked",
      platformId: "WALK",
      staffUsername: "frontdesk",
      checkIn: from,
      checkOut: to,
      nights: 1,
      roomStays: [{ roomIds: [roomId], from, to }],
    });

    for (const [rangeStart, rangeEnd, expectedAvailable] of [
      [previousNight, checkIn, true],
      [checkIn, checkOut, false],
      [checkOut, nextNight, true],
    ] as const) {
      const availability = response();
      await bookingController.getRoomAvailability(
        request({ query: { checkIn: rangeStart, checkOut: rangeEnd } }),
        availability,
      );
      assert.equal(availability.statusCode, 200);
      assert.equal(!availability.body.occupiedRoomIds.includes(roomId), expectedAvailable);

      const block = response();
      await createRoomBlock(
        request({ body: { roomId, from: rangeStart, to: rangeEnd, reason: "Synthetic boundary test" } }),
        block,
      );
      assert.equal(block.statusCode, expectedAvailable ? 201 : 409, `${roomId}: ${rangeStart}–${rangeEnd}`);
      if (!expectedAvailable) assert.equal(block.body.error, "ROOM_CONFLICT");
    }
  }
  assert.equal(await RoomBlock.countDocuments(), 4);
});

for (const [year, month, lastNight, nextMonth] of [
  [2026, 8, "2026-09-30", "2026-10-01"],
  [2026, 11, "2026-12-31", "2027-01-01"],
  [2028, 1, "2028-02-29", "2028-03-01"],
] as const) {
  test(`frontend drag boundaries create a persisted single-night block for ${lastNight}`, async () => {
    // Execute the actual pure frontend module without writing compiled files.
    const source = readFileSync(path.resolve(__dirname, "../../frontend/src/helpers/calendarSelection.ts"), "utf8");
    const exports: {
      calendarMonthBoundaries?: (year: number, month: number) => Date[];
      calendarBoundaryAtPointer?: (columns: { left: number; right: number }[], x: number) => number;
      calendarDragEndpoint?: (anchor: number, boundary: number) => number;
    } = {};
    runInNewContext(transpileModule(source, { compilerOptions: { module: ModuleKind.CommonJS } }).outputText, { exports });
    const boundaries = exports.calendarMonthBoundaries!(year, month);
    const nightCount = boundaries.length - 1;
    const columns = Array.from({ length: nightCount }, (_, index) => ({ left: index * 40, right: (index + 1) * 40 }));
    const endIndex = exports.calendarDragEndpoint!(nightCount - 1, exports.calendarBoundaryAtPointer!(columns, nightCount * 40 - 2));
    const key = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const range = { from: key(boundaries[nightCount - 1]), to: key(boundaries[endIndex]) };
    assert.deepEqual(range, { from: lastNight, to: nextMonth });
    const created = response();
    await createRoomBlock(request({ body: { ...range, roomId: "Window", reason: "Synthetic boundary regression", reasonType: "maintenance" } }), created);
    assert.equal(created.statusCode, 201, JSON.stringify(created.body));
    const stored = await RoomBlock.findOne({ roomIds: "Window" }).lean();
    assert.ok(stored);
    assert.equal((new Date(stored.to).getTime() - new Date(stored.from).getTime()) / 86400000, 1);
    const occupied = response();
    await bookingController.getRoomAvailability(request({ query: { checkIn: lastNight, checkOut: nextMonth } }), occupied);
    assert.ok(occupied.body.occupiedRoomIds.includes("Window"));
  });
}

test("active blocks feed calendar and availability while preserving half-open boundaries", async () => {
  const created = response();
  await createRoomBlock(
    request({
      body: { roomId: "Window", from: localDate(), to: localDate(2), reason: "ซ่อมแอร์" },
    }),
    created,
  );
  assert.equal(created.statusCode, 201, JSON.stringify(created.body));

  const availability = response();
  await bookingController.getRoomAvailability(
    request({ query: { checkIn: localDate(1), checkOut: localDate(2) } }),
    availability,
  );
  assert.equal(availability.statusCode, 200);
  assert.ok(availability.body.occupiedRoomIds.includes("Window"));

  const now = new Date();
  const calendar = response();
  await bookingController.getMonthCalendar(
    request({ query: { year: now.getFullYear(), month: now.getMonth() } }),
    calendar,
  );
  assert.equal(calendar.statusCode, 200);
  assert.equal(calendar.body.find((room: any) => room.roomId === "Window").blocks.length, 1);

  const overlap = response();
  await bookingController.newBooking(
    request({ body: bookingBody("BLOCKED-BOOKING", "Window", localDate(1), localDate(2)) }),
    overlap,
    (() => undefined) as any,
  );
  assert.equal(overlap.statusCode, 409);
  assert.equal(overlap.body.error, "ROOM_BLOCK_CONFLICT");

  const boundary = response();
  await bookingController.newBooking(
    request({ body: bookingBody("BOUNDARY-BOOKING", "Window", localDate(2), localDate(3)) }),
    boundary,
    (() => undefined) as any,
  );
  assert.equal(boundary.statusCode, 201, JSON.stringify(boundary.body));
});

test("checked-in room moves allow adjacent stays and blocks with mixed midnight storage", async () => {
  const [start, moveDay, end] = [localDate(5), localDate(6), localDate(7)];
  const utcMidnight = (day: string) => new Date(`${day}T00:00:00Z`);
  const bangkokMidnight = (day: string) => new Date(`${day}T00:00:00+07:00`);
  const fixture = {
    revision: 0,
    name: "Synthetic room move",
    status: "checkedIn" as const,
    platformId: "WALK" as const,
    staffUsername: "frontdesk",
    transactions: [{ type: "roomCharge" as const, paymentMethod: "Unpaid" as const, amount: 500 }],
  };
  await Booking.create([
    {
      ...fixture,
      bookingId: "ADJACENT-ROOM-STAY",
      checkIn: utcMidnight(localDate(4)),
      checkOut: utcMidnight(start),
      nights: 1,
      roomStays: [{ roomIds: ["Pottery 2"], from: utcMidnight(localDate(4)), to: utcMidnight(start) }],
    },
    {
      ...fixture,
      bookingId: "SYNTHETIC-SPLIT-STAY",
      checkIn: bangkokMidnight(start),
      checkOut: bangkokMidnight(end),
      nights: 2,
      roomStays: [{ roomIds: ["Pottery 2"], from: bangkokMidnight(start), to: bangkokMidnight(end) }],
    },
  ]);
  await RoomBlock.create({
    roomId: "Siesta 2",
    from: bangkokMidnight(end),
    to: bangkokMidnight(localDate(8)),
    createdBy: "frontdesk",
    reason: "Synthetic adjacent room block",
  });

  for (const [roomId, checkIn, checkOut] of [
    ["Pottery 2", start, moveDay],
    ["Siesta 2", moveDay, end],
  ]) {
    const availability = response();
    await bookingController.getRoomAvailability(
      request({ query: { checkIn, checkOut, excludeBookingId: "SYNTHETIC-SPLIT-STAY" } }),
      availability,
    );
    assert.equal(availability.statusCode, 200);
    assert.ok(!availability.body.occupiedRoomIds.includes(roomId), `${roomId} is available`);
  }

  const moved = response();
  await bookingController.manageRoomStays(
    request({
      params: { bookingId: "SYNTHETIC-SPLIT-STAY" },
      method: "PATCH",
      url: "/bookings/manageRoomStays/SYNTHETIC-SPLIT-STAY",
      body: {
        expectedRevision: 0,
        roomStays: [
          { roomIds: ["Pottery 2"], from: start, to: moveDay },
          { roomIds: ["Siesta 2"], from: moveDay, to: end },
        ],
      },
    }),
    moved,
  );
  assert.equal(moved.statusCode, 200, JSON.stringify(moved.body));

  const actualConflict = response();
  await bookingController.getRoomAvailability(
    request({ query: { checkIn: moveDay, checkOut: localDate(8), excludeBookingId: "SYNTHETIC-SPLIT-STAY" } }),
    actualConflict,
  );
  assert.ok(actualConflict.body.occupiedRoomIds.includes("Siesta 2"));
});

test("one grouped block covers multiple rooms and appears on every calendar row", async () => {
  const created = response();
  await createRoomBlock(
    request({
      body: {
        roomIds: ["Homespan 1", "Homespan 2", "Homespan 3"],
        from: localDate(),
        to: localDate(2),
        reason: "ปิดเตียงทั้งกลุ่ม",
      },
    }),
    created,
  );
  assert.equal(created.statusCode, 201, JSON.stringify(created.body));
  assert.deepEqual(created.body.block.roomIds, [
    "Homespan 1",
    "Homespan 2",
    "Homespan 3",
  ]);
  assert.equal(await RoomBlock.countDocuments(), 1);

  const now = new Date();
  const calendar = response();
  await bookingController.getMonthCalendar(
    request({ query: { year: now.getFullYear(), month: now.getMonth() } }),
    calendar,
  );
  const groupedRows = calendar.body.filter((room: any) =>
    ["Homespan 1", "Homespan 2", "Homespan 3"].includes(room.roomId),
  );
  assert.equal(groupedRows.length, 3);
  assert.ok(groupedRows.every((room: any) => room.blocks.length === 1));
  assert.equal(
    new Set(groupedRows.map((room: any) => room.blocks[0].blockId)).size,
    1,
  );

  const conflict = response();
  await createRoomBlock(
    request({
      body: {
        roomIds: ["Homespan 3", "Homespan 4"],
        from: localDate(1),
        to: localDate(3),
        reason: "ช่วงทับซ้อน",
      },
    }),
    conflict,
  );
  assert.equal(conflict.statusCode, 409);
  assert.equal(await RoomBlock.countDocuments(), 1);
});

test("release is idempotent, audited once, and restores availability", async () => {
  const created = response();
  await createRoomBlock(
    request({
      body: { roomId: "Siesta 1", from: localDate(), to: localDate(1), reason: "ทำความสะอาดใหญ่" },
    }),
    created,
  );
  const blockId = String(created.body.block._id);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const released = response();
    await releaseRoomBlock(
      request({ params: { blockId }, method: "PATCH", url: `/bookings/room-blocks/${blockId}/release` }),
      released,
    );
    assert.equal(released.statusCode, 200);
  }

  const stored = await RoomBlock.findById(blockId).lean();
  assert.equal(stored?.releasedBy, "frontdesk");
  assert.ok(stored?.releasedAt);
  assert.equal(await Activity.countDocuments({ action: "CREATE_ROOM_BLOCK" }), 1);
  assert.equal(await Activity.countDocuments({ action: "RELEASE_ROOM_BLOCK" }), 1);

  const booking = response();
  await bookingController.newBooking(
    request({ body: bookingBody("AFTER-RELEASE", "Siesta 1", localDate(), localDate(1)) }),
    booking,
    (() => undefined) as any,
  );
  assert.equal(booking.statusCode, 201, JSON.stringify(booking.body));
});

test("booking date edits and room moves reject active blocks", async () => {
  await Booking.create({
    revision: 0,
    name: "Editable guest",
    bookingId: "EDIT-INTO-BLOCK",
    status: "booked",
    platformId: "WALK",
    staffUsername: "frontdesk",
    checkIn: new Date(`${localDate()}T00:00:00`),
    checkOut: new Date(`${localDate(1)}T00:00:00`),
    nights: 1,
    roomStays: [{ roomIds: ["Balcony"], from: localDate(), to: localDate(1) }],
    transactions: [{ type: "roomCharge", paymentMethod: "Unpaid", amount: 500 }],
  });
  await RoomBlock.create({
    roomId: "Balcony",
    from: new Date(`${localDate(1)}T00:00:00`),
    to: new Date(`${localDate(2)}T00:00:00`),
    reason: "Maintenance",
    createdBy: "frontdesk",
  });

  const edited = response();
  await bookingController.editBooking(
    request({
      params: { bookingId: "EDIT-INTO-BLOCK" },
      method: "PATCH",
      url: "/bookings/editBooking/EDIT-INTO-BLOCK",
      body: {
        expectedRevision: 0,
        booking: {
          name: "Editable guest",
          checkIn: localDate(),
          checkOut: localDate(2),
          platformId: "WALK",
          note: "",
        },
      },
    }),
    edited,
  );
  assert.equal(edited.statusCode, 409);

  await Booking.create({
    revision: 0,
    name: "Moving guest",
    bookingId: "MOVE-INTO-BLOCK",
    status: "booked",
    platformId: "WALK",
    staffUsername: "frontdesk",
    checkIn: new Date(`${localDate()}T00:00:00`),
    checkOut: new Date(`${localDate(1)}T00:00:00`),
    nights: 1,
    roomStays: [{ roomIds: ["Window"], from: localDate(), to: localDate(1) }],
    transactions: [{ type: "roomCharge", paymentMethod: "Unpaid", amount: 500 }],
  });
  await RoomBlock.create({
    roomId: "Siesta 4",
    from: new Date(`${localDate()}T00:00:00`),
    to: new Date(`${localDate(1)}T00:00:00`),
    reason: "Maintenance",
    createdBy: "frontdesk",
  });

  const moved = response();
  await bookingController.manageRoomStays(
    request({
      params: { bookingId: "MOVE-INTO-BLOCK" },
      method: "PATCH",
      url: "/bookings/manageRoomStays/MOVE-INTO-BLOCK",
      body: {
        expectedRevision: 0,
        roomStays: [{ roomIds: ["Siesta 4"], from: localDate(), to: localDate(1) }],
      },
    }),
    moved,
  );
  assert.equal(moved.statusCode, 409, JSON.stringify(moved.body));
  assert.equal(moved.body.error, "ROOM_CONFLICT");
});

test("concurrent booking and block creation cannot both acquire the same room-night", async () => {
  const blockResponse = response();
  const bookingResponse = response();
  await Promise.all([
    createRoomBlock(
      request({
        body: { roomId: "Veranda 1", from: localDate(), to: localDate(1), reason: "ตรวจสภาพ" },
      }),
      blockResponse,
    ),
    bookingController.newBooking(
      request({ body: bookingBody("RACING-BOOKING", "Veranda 1", localDate(), localDate(1)) }),
      bookingResponse,
      (() => undefined) as any,
    ),
  ]);

  assert.deepEqual(
    [blockResponse.statusCode, bookingResponse.statusCode].sort(),
    [201, 409],
  );
  assert.equal(
    (await RoomBlock.countDocuments({ releasedAt: { $exists: false } })) +
      (await Booking.countDocuments({ bookingId: "RACING-BOOKING" })),
    1,
  );
});

test("room-block creation saves its category and rejects unknown categories", async () => {
  const body = {
    roomIds: ["Balcony"],
    from: localDate(),
    to: localDate(2),
    reason: HOUSE_USE_ROOM_BLOCK_REASON,
    reasonType: "house_use",
  };
  const invalid = response();
  await createRoomBlock(request({ body: { ...body, reasonType: "invalid" } }), invalid);
  assert.equal(invalid.statusCode, 400);
  assert.equal(await RoomBlock.countDocuments(), 0);

  const created = response();
  await createRoomBlock(request({ body }), created);
  assert.equal(created.statusCode, 201);
  assert.equal((await RoomBlock.findById(created.body.block._id).lean())?.reasonType, "house_use");
});

test("dashboard occupancy excludes every standalone block", async () => {
  const julyDate = (day: number) => new Date(`2026-07-${String(day).padStart(2, "0")}T00:00:00+07:00`);
  await RoomBlock.create([
    { roomIds: ["Balcony"], from: julyDate(1), to: julyDate(3), reasonType: "house_use", reason: "Synthetic internal stay", createdBy: "test-staff" },
    { roomId: "Siesta 1", from: julyDate(1), to: julyDate(2), reason: HOUSE_USE_ROOM_BLOCK_REASON, createdBy: "test-staff" },
    { roomIds: ["Pottery 1"], from: julyDate(1), to: julyDate(5), releasedAt: new Date("2026-07-03T05:00:00.000Z"), reasonType: "house_use", reason: "Synthetic released stay", createdBy: "test-staff" },
    { roomIds: ["Wicker 1"], from: julyDate(1), to: julyDate(31), reasonType: "maintenance", reason: "Synthetic maintenance", createdBy: "test-staff" },
    { roomIds: ["Wicker 2"], from: julyDate(1), to: julyDate(31), reasonType: "other", reason: HOUSE_USE_ROOM_BLOCK_REASON, createdBy: "test-staff" },
  ]);

  const dashboard = response();
  await bookingController.getAdminDashboardStats({
    user: { userId: "test-admin-id", username: "test-admin", admin: true },
    query: { month: "2026-07", revenueRange: "mtd" },
  } as any, dashboard);
  assert.equal(dashboard.statusCode, 200);
  assert.equal(dashboard.body.occupancyRate, 0);
  assert.equal(dashboard.body.rangeOccupancyRate, 0);
  const firstDay = dashboard.body.revenueSeries.find((point: any) => point.date === "2026-07-01");
  const releaseDay = dashboard.body.revenueSeries.find((point: any) => point.date === "2026-07-03");
  assert.equal(firstDay.occupiedCapacity, 0);
  assert.equal(firstDay.occupancyRate, 0);
  assert.equal(releaseDay.occupiedCapacity, 0);
  assert.equal(dashboard.body.monthlyGrossRevenue, 0);
  assert.equal(dashboard.body.monthlyCollectedRevenue, 0);
});


const swapFixture = async (includeThird = true) => {
  const day = (n: number) => localDate(n + 4);
  const create = (bookingId: string, room: string, a: number, b: number) => Booking.create({
    bookingId, name: bookingId, revision: 0, platformId: "WALK", status: "booked",
    staffUsername: "demo", checkIn: day(a), checkOut: day(b), nights: b - a,
    roomStays: [{ roomIds: [room], from: day(a), to: day(b) }],
    transactions: [{ type: "roomCharge", amount: 100, paymentMethod: "Unpaid" }],
  });
  await create("TEST-A", "Siesta 1", 0, 5);
  await create("TEST-B", "Siesta 2", 0, 2);
  if (includeThird) await create("TEST-C", "Siesta 2", 2, 5);
  return {
    source: "Siesta 1", target: "Siesta 2", bookingId: "TEST-A", revision: 0, from: day(0), to: day(5),
    swap: { bookingId: "TEST-B", from: day(0), to: day(2), revision: 0 },
  };
};

async function swapCall(body: Record<string, unknown>, save = false) {
  const res = response();
  await (save ? saveRoomSwap : previewRoomSwap)(request({ body }), res);
  return res;
}

test("room swap defaults to overlap, recommends avoiding a move, leaves third guest alone", async () => {
  const body = await swapFixture();
  const preview = await swapCall(body);
  assert.equal(preview.statusCode, 200);
  const [a, b] = preview.body.options;
  assert.equal(a.mode, "overlap");
  assert.equal(a.people.length, 2);
  assert.deepEqual(a.people[0].newMoves, [body.swap.to]);
  assert.equal(b.people.length, 3);
  assert.equal(preview.body.recommended, "entire");
  const before = await Booking.find().sort({ bookingId: 1 }).lean();
  assert.equal((await swapCall({ ...body, token: a.token }, true)).statusCode, 200);
  const after = await Booking.find().sort({ bookingId: 1 }).lean();
  assert.deepEqual(after[0].roomStays.map(s => s.roomIds), [["Siesta 2"], ["Siesta 1"]]);
  assert.deepEqual(after[1].roomStays[0].roomIds, ["Siesta 1"]);
  assert.deepEqual(after[2], before[2]);
  assert.deepEqual(after.map(r => r.transactions), before.map(r => r.transactions));
  assert.deepEqual(after.map(r => r.checkIn), before.map(r => r.checkIn));
  assert.deepEqual(after.map(r => r.checkOut), before.map(r => r.checkOut));
});

test("room swap rechecks the extra guest and rejects stale or replayed confirmations", async () => {
  const body = await swapFixture();
  const preview = await swapCall(body);
  const token = preview.body.options[1].token;
  await Booking.updateOne({ bookingId: "TEST-C" }, { $inc: { revision: 1 } });
  assert.equal((await swapCall({ ...body, token }, true)).statusCode, 409);
  assert.equal(await Activity.countDocuments(), 0);
  assert.equal(await Booking.countDocuments({ revision: 0 }), 2);
  const fresh = (await swapCall(body)).body.options[1].token;
  const results = await Promise.all([1, 2].map(() => swapCall({ ...body, token: fresh }, true)));
  assert.deepEqual(results.map(r => r.statusCode).sort(), [200, 409]);
  const history = await Activity.find().lean();
  assert.equal(history.length, 3);
  assert.equal(new Set(history.map(h => (h.details as any).summary.swapId)).size, 1);
  const rows = await Booking.find().sort({ bookingId: 1 }).lean();
  assert.deepEqual(rows.map(r => r.roomStays.map(s => s.roomIds[0])), [["Siesta 2"], ["Siesta 1"], ["Siesta 1"]]);
});

test("room swap prefers a clean exchange, falls back to overlap when a block appears", async () => {
  const body = await swapFixture(false);
  const first = (await swapCall(body)).body.options;
  assert.equal(first.length, 1);
  assert.equal(first[0].mode, "entire");
  await RoomBlock.create({ roomIds: [body.target], from: body.swap.to, to: body.to,
    createdBy: "demo", reason: "Synthetic block" });
  assert.equal((await swapCall({ ...body, token: first[0].token }, true)).statusCode, 409);
  const second = (await swapCall(body)).body.options;
  assert.equal(second.length, 1);
  assert.equal(second[0].mode, "overlap");
});

test("room swap rolls back both bookings and audit when a later activity fails", async () => {
  const body = await swapFixture();
  const token = (await swapCall(body)).body.options[1].token;
  const original = Activity.prototype.save;
  let written = 0;
  Activity.prototype.save = async function (this: any, ...args: any[]) {
    if (++written === 2) throw new Error("Simulated audit failure");
    return original.apply(this, args);
  } as typeof original;
  try {
    assert.equal((await swapCall({ ...body, token }, true)).statusCode, 500);
    assert.equal(written, 2);
    assert.equal(await Booking.countDocuments({ revision: 0 }), 3);
    assert.equal(await Activity.countDocuments(), 0);
  } finally {
    Activity.prototype.save = original;
  }
});

test("room swap preserves the other bed and completed nights when scheduling a move", async () => {
  const body = await swapFixture(false);
  const start = localDate(-2);
  await Booking.updateOne({ bookingId: body.bookingId }, { $set: {
    status: "checkedIn", checkIn: start,
    roomStays: [{ from: start, to: body.to, roomIds: [body.source, "Siesta 3"] }],
  } });
  const input = { ...body, from: start, effective: localDate(5) };
  const preview = await swapCall(input);
  assert.equal(preview.statusCode, 200);
  assert.equal(preview.body.inHouse, true);
  assert.equal((await swapCall({ ...input, token: preview.body.options[0].token }, true)).statusCode, 200);
  const saved = (await Booking.findOne({ bookingId: body.bookingId }).lean())!;
  assert.deepEqual(saved.roomStays.map(s => s.roomIds), [[body.source, "Siesta 3"], [body.target, "Siesta 3"]]);
  assert.equal(saved.roomStays[0].to.getTime(), Date.parse(input.effective + "T00:00:00+07:00"));
});

test("room swap never includes another in-house guest in the alternative", async () => {
  const body = await swapFixture();
  await Booking.updateOne({ bookingId: "TEST-C" }, { $set: { status: "checkedIn" } });
  const preview = await swapCall(body);
  assert.equal(preview.body.options.length, 1);
  assert.equal(preview.body.options[0].mode, "overlap");
  assert.equal(preview.body.recommended, null);
});

test("room swap never splits a bystander to cover a longer stay, in either direction", async () => {
  const body = await swapFixture();
  const end = localDate(10);
  await Booking.updateOne({ bookingId: "TEST-C" }, { $set: { checkOut: end, "roomStays.0.to": end } });
  const reverse = { ...body.swap, source: body.target, target: body.source,
    swap: { bookingId: body.bookingId, from: body.from, to: body.to, revision: 0 } };
  for (const input of [body, reverse]) {
    const preview = await swapCall(input);
    assert.equal(preview.statusCode, 200);
    assert.equal(preview.body.options.length, 1);
    assert.equal(preview.body.recommended, null);
    const [only] = preview.body.options;
    assert.equal(only.mode, "overlap");
    assert.deepEqual(only.people.map((p: { bookingId: string }) => p.bookingId),
      [input.bookingId, input.swap.bookingId]);
  }
});

test("a swap starting mid-stay discloses the transfer and keeps the picked pair first", async () => {
  const body = await swapFixture();
  const input = { ...body, swap: { ...body.swap, bookingId: "TEST-C", from: body.swap.to, to: body.to } };
  const preview = await swapCall(input);
  assert.equal(preview.statusCode, 200);
  const [overlap, entire] = preview.body.options;
  assert.deepEqual(overlap.people[0].newMoves, [body.swap.to]);
  assert.deepEqual(entire.people[0].newMoves, []);
  assert.deepEqual(entire.people.map((p: { bookingId: string }) => p.bookingId), ["TEST-A", "TEST-C", "TEST-B"]);
  assert.equal(preview.body.recommended, "entire");
});

test("a clean direct swap is still available when overlap would add a sixth stay", async () => {
  const body = await swapFixture(false);
  const earlier = Array.from({ length: 4 }, (_, i) => ({
    from: localDate(i), to: localDate(i + 1), roomIds: [`Siesta ${i + 3}`],
  }));
  await Booking.updateOne({ bookingId: body.bookingId }, { $set: {
    checkIn: earlier[0].from, nights: 9,
    roomStays: [...earlier, { from: body.from, to: body.to, roomIds: [body.source] }],
  } });
  const preview = await swapCall(body);
  assert.equal(preview.statusCode, 200);
  assert.equal(preview.body.options.length, 1);
  const [choice] = preview.body.options;
  assert.equal(choice.mode, "entire");
  assert.equal((await swapCall({ ...body, token: choice.token }, true)).statusCode, 200);
  const saved = (await Booking.findOne({ bookingId: body.bookingId }).lean())!;
  assert.deepEqual(saved.roomStays.map(s => s.roomIds), [...earlier.map(s => s.roomIds), [body.target]]);
});

test("immediate room moves and undo require the last saved revision and an available bed", async () => {
  const { bookingId, source, from, to } = await swapFixture(false);
  const move = async (room: string, expectedRevision: number) => {
    const res = response();
    await bookingController.manageRoomStays(request({
      params: { bookingId }, method: "PATCH", url: "/bookings/manageRoomStays/" + bookingId,
      body: { expectedRevision, roomStays: [{ roomIds: [room], from, to }] },
    }), res);
    return res;
  };
  const first = await move("Siesta 3", 0);
  assert.equal(first.statusCode, 200);
  assert.equal(first.body.booking.revision, 1);
  assert.equal((await move(source, 0)).statusCode, 409);
  const undo = await move(source, 1);
  assert.equal(undo.statusCode, 200);
  assert.deepEqual(undo.body.booking.roomStays[0].roomIds, [source]);
  assert.equal((await move("Siesta 3", 2)).statusCode, 200);
  await RoomBlock.create({ roomIds: [source], from, to, createdBy: "demo", reason: "Synthetic block" });
  assert.equal((await move(source, 3)).statusCode, 409);
  const saved = (await Booking.findOne({ bookingId }).lean())!;
  assert.equal(saved.revision, 3);
  assert.deepEqual(saved.roomStays[0].roomIds, ["Siesta 3"]);
});

test("failed activity writes roll back both a room move and its undo", async () => {
  const { bookingId, source, from, to } = await swapFixture(false);
  const move = async (room: string, expectedRevision: number) => {
    const res = response();
    await bookingController.manageRoomStays(request({
      params: { bookingId }, method: "PATCH", url: "/bookings/manageRoomStays/" + bookingId,
      body: { expectedRevision, roomStays: [{ roomIds: [room], from, to }] },
    }), res);
    return res.statusCode;
  };
  const original = Activity.prototype.save;
  const target = "Siesta 3";
  for (const [revision, destination] of [target, source].entries()) {
    try {
      Activity.prototype.save = async () => { throw new Error("Synthetic audit failure"); };
      assert.equal(await move(destination, revision), 500);
    } finally {
      Activity.prototype.save = original;
    }
    const saved = (await Booking.findOne({ bookingId }).lean())!;
    assert.deepEqual(saved.roomStays[0].roomIds, [revision ? target : source]);
    assert.equal(saved.revision, revision);
    assert.equal(await Activity.countDocuments({ bookingId }), revision);
    assert.equal(await move(destination, revision), 200);
    assert.equal(await Activity.countDocuments({ bookingId }), revision + 1);
  }
});
