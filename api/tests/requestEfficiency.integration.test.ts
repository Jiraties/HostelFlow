import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Server } from "node:http";
import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { MongoMemoryServer } from "mongodb-memory-server";
import Booking from "../src/models/booking";
import User from "../src/models/user";
import Activity from "../src/models/activity";
import FinancialCorrectionRequest from "../src/models/financialCorrectionRequest";
let database: MongoMemoryServer;
let server: Server;
let url: string;
let adminCookie: string;
let otherAdminCookie: string;
let staffCookie: string;

before(async () => {
  process.env.NODE_ENV = "test";
  process.env.JWT_SECRET = randomBytes(32).toString("hex");
  process.env.CRYPTO_SECRET = randomBytes(32).toString("hex");
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri(), { monitorCommands: true, dbName: "synthetic_read_tests" });
  const { createApp } = require("../src/app");
  server = createApp({ NODE_ENV: "test" }).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const makeCookie = async (admin: boolean, label = admin ? "admin" : "staff") => {
    const user = await User.create({ username: `synthetic-reads-${label}`, name: "Synthetic read test user", admin, active: true, currentSessionId: "synthetic-reads-test-session" });
    const token = jwt.sign({ userId: String(user._id), sessionId: user.currentSessionId }, process.env.JWT_SECRET!, { expiresIn: "1h" });
    return `token=${token}`;
  };
  adminCookie = await makeCookie(true);
  staffCookie = await makeCookie(false);
  otherAdminCookie = await makeCookie(true, "other-admin");
});

after(async () => {
  if (server) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  await mongoose.disconnect();
  if (database) await database.stop();
});

const get = (path: string, cookie = adminCookie) => fetch(`${url}${path}`, { headers: cookie ? { Cookie: cookie } : {} });


const measured = async (path: string, cookie = adminCookie) => {
  const commands: string[] = [];
  const client = mongoose.connection.getClient();
  const capture = ({ commandName }: { commandName: string }) => {
    if (["find", "aggregate", "count"].includes(commandName)) commands.push(commandName);
  };
  client.on("commandStarted", capture);
  try {
    const response = await get(path, cookie);
    assert.equal(response.status, 200);
    return { data: await response.json(), reads: commands.length - 1 }; // exclude auth
  } finally {
    client.off("commandStarted", capture);
  }
};

test("admin badges match the separate endpoints without reading the pending list", async () => {
  assert.equal((await get("/finance/sidebar-counts", staffCookie)).status, 403);
  await FinancialCorrectionRequest.collection.insertOne({ status: "pending" });
  const pending = await measured("/finance/correction-requests?status=pending");
  assert.equal(pending.reads, 1);
  assert.equal(pending.data.pendingCount, 1);
  const yesterday = new Date(Date.now() - 86400000);
  await Booking.collection.insertMany([
    { bookingId: "synthetic-arrival", status: "booked", checkIn: yesterday },
    { bookingId: "synthetic-departure", status: "checkedIn", checkOut: yesterday },
  ]);
  const reviews = await measured("/finance/review-events/count");
  const overdue = await measured("/bookings/getNeedsReviewBookings/count");
  assert.equal(overdue.data.count, 2);
  const badges = await measured("/finance/sidebar-counts");
  assert.equal(badges.reads, 7);
  assert.deepEqual(badges.data, { booking: overdue.data.count, finance: reviews.data.count + 1 });
  const finance = await measured("/finance/sidebar-counts?booking=omit");
  assert.equal(finance.reads, 5);
  assert.deepEqual(finance.data, { ...badges.data, booking: null });
});

test("dashboard reads occupancy once and standalone departures retain it", async () => {
  const arrivals = await measured("/bookings/getTodayBookings/arrivals", staffCookie);
  const departures = await measured("/bookings/getTodayBookings/departures", staffCookie);
  const slim = await measured("/bookings/getTodayBookings/departures?occupancy=omit", staffCookie);
  const lists = await measured("/bookings/getNeedsReviewBookings", staffCookie);
  assert.equal(departures.data.occupancy, arrivals.data.occupancy);
  assert.equal(departures.reads, 2);
  assert.deepEqual(slim.data, { bookings: departures.data.bookings });
  assert.equal(arrivals.reads + slim.reads + lists.reads, 5);
});

test("parallel activity aggregation preserves filters, totals, ties and empty ranges", async () => {
  const timestamp = new Date("2030-01-03T12:00:00");
  await Activity.collection.insertMany([
    { staffUsername: "demo-b", action: "LOGIN", timestamp },
    { staffUsername: "demo-a", action: "LOGIN", timestamp },
    { staffUsername: "demo-a", action: "LOGOUT", timestamp: new Date("2030-01-04T00:00:00") },
  ]);
  const path = "/activities/admin/stats?from=2030-01-03&to=2030-01-03";
  assert.equal((await get(path, staffCookie)).status, 403);
  const result = await measured(path);
  assert.equal(result.reads, 2);
  assert.deepEqual(result.data, {
    totalActions: 2,
    byStaff: ["demo-a", "demo-b"].map(staffUsername => ({ staffUsername, count: 1 })),
    byAction: [{ action: "LOGIN", count: 2 }],
  });
  assert.deepEqual((await measured(path + "&action=LOGOUT")).data,
    { totalActions: 0, byStaff: [], byAction: [] });
});

test("stale edits cannot restore permissions and concurrent snapshots have one winner", async () => {
  const original = { name: "Synthetic", admin: true, active: true };
  const target = await User.create({ username: "synthetic-target", ...original });
  const patch = (body: object, cookie = adminCookie) =>
    fetch(url + "/auth/users/" + target._id, {
      method: "PATCH", headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  assert.equal((await patch({ name: "Denied" }, staffCookie)).status, 403);
  const disabled = { ...original, active: false, admin: false };
  assert.equal((await patch({ ...disabled, expected: original })).status, 200);
  // Already-open older editors submit both flags even for a name-only edit.
  for (const stale of [{ ...original, name: "Stale" }, { admin: true }, { active: true }]) {
    assert.equal((await patch(stale, otherAdminCookie)).status, 409);
  }
  assert.equal((await patch(disabled)).status, 200);
  assert.equal((await patch({ ...original, name: "Stale", expected: original }, otherAdminCookie)).status, 409);
  const edits = await Promise.all([
    patch({ name: "First", expected: disabled }),
    patch({ name: "Second", expected: disabled }, otherAdminCookie),
  ]);
  assert.deepEqual(edits.map(res => res.status).sort(), [200, 409]);
  assert.equal((await patch({ name: "Legacy" })).status, 200);
  const saved = await User.findById(target._id).lean();
  assert.equal(saved?.admin, false);
  assert.equal(saved?.active, false);
  assert.equal(saved?.name, "Legacy");
  assert.equal((await patch({
    expected: { ...disabled, name: "Legacy" }, admin: true, active: true,
  })).status, 200);
  assert.equal((await patch(disabled, otherAdminCookie)).status, 409);
  const restored = await User.findById(target._id).lean();
  assert.equal(restored?.active, true);
  assert.equal(restored?.admin, true);
});

test("finance failure preserves independent counts and finance-only failure returns 503", async t => {
  t.mock.method(FinancialCorrectionRequest, "countDocuments", () => Promise.reject(new Error("offline")));
  const partial = await get("/finance/sidebar-counts");
  assert.equal(partial.status, 200);
  const { count } = await (await get("/bookings/getNeedsReviewBookings/count")).json();
  assert.deepEqual(await partial.json(), { booking: count, finance: null });
  assert.equal((await get("/finance/sidebar-counts?booking=omit")).status, 503);
});

test("stalled finance cannot hold the combined badge response indefinitely", async t => {
  t.mock.method(FinancialCorrectionRequest, "countDocuments", () => new Promise(() => {}));
  const partial = await get("/finance/sidebar-counts");
  assert.equal(partial.status, 200);
  const { count } = await (await get("/bookings/getNeedsReviewBookings/count")).json();
  assert.deepEqual(await partial.json(), { booking: count, finance: null });
});
