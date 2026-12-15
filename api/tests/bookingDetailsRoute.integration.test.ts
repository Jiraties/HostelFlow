import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import express from "express";

import Booking from "../src/models/booking";
import bookingsRouter from "../src/routes/bookings";

test("booking details route looks up the decoded reference exactly", async (t) => {
  const findOne = t.mock.method(Booking, "findOne", (filter: { bookingId: string }) => ({
    lean: async () => ({ bookingId: filter.bookingId, transactions: [] }),
  }));
  const app = express();
  app.use("/bookings", bookingsRouter);
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const { port } = server.address() as AddressInfo;
    const cases = [
      ["SYNTHETIC%2FBOOKING-123", "SYNTHETIC/BOOKING-123"],
      ["SYNTHETIC-BOOKING-123", "SYNTHETIC-BOOKING-123"],
    ];
    for (const [pathSegment, bookingId] of cases) {
      const response = await fetch(
        `http://127.0.0.1:${port}/bookings/getBookingById/${pathSegment}`,
      );
      assert.equal(response.status, 200);
      const details = await response.json() as { bookingId: string };
      assert.equal(details.bookingId, bookingId);
    }
    assert.deepEqual(findOne.mock.calls.map(({ arguments: args }) => args), [
      [{ bookingId: "SYNTHETIC/BOOKING-123" }],
      [{ bookingId: "SYNTHETIC-BOOKING-123" }],
    ]);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  }
});

test("booking actions decode a single path segment before running any writes", async () => {
  const app = express();
  // Stop at parameter resolution so no booking or payment is modified.
  bookingsRouter.param("bookingId", (req, res, next, id) => {
    if (req.method === "GET") return next();
    res.json({ id, route: req.route.path });
  });
  app.use("/bookings", bookingsRouter);
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const { port } = server.address() as AddressInfo;
    const reference = "TEST/ห้อง 1?x=1#note%2F";
    for (const [method, route] of [
      ["PUT", "/checkIn/:bookingId"],
      ["PATCH", "/cancelBooking/:bookingId"],
      ["PATCH", "/manageRoomStays/:bookingId"],
      ["PATCH", "/editBooking/:bookingId"],
      ["POST", "/:bookingId/extensions"],
      ["DELETE", "/removeBooking/:bookingId"],
    ]) {
      const path = route.replace(":bookingId", encodeURIComponent(reference));
      const response = await fetch(`http://127.0.0.1:${port}/bookings${path}`, { method });
      assert.equal(response.status, 200, route);
      assert.deepEqual(await response.json(), { id: reference, route });
    }
  } finally {
    server.close();
  }
});
