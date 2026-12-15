import assert from "node:assert/strict";
import { test } from "node:test";
import type { Request, Response } from "express";
import { newBooking } from "../src/controller/booking";
import { extendBooking } from "../src/services/bookingExtension";

test("creation rejects pasted confirmation text before database access", async () => {
  const req = {
    user: { username: "synthetic" },
    body: { booking: {
      name: "Synthetic", checkIn: "2030-01-01", checkOut: "2030-01-02",
      roomIds: ["TEST"], platformId: "BOOK", paymentMethod: "OTA",
      bookingId: "Guest name: SYNTHETIC",
    } },
  } as unknown as Request;
  const res = {
    status(code: number) { assert.equal(code, 400); return this; },
    json(body: { error: string }) { return body.error; },
  } as unknown as Response;
  assert.equal(await newBooking(req, res, assert.fail), "INVALID_BOOKING_ID");
});

test("extension checks the new reference independently of the existing ID", async () => {
  await assert.rejects(extendBooking({
    bookingId: "LEGACY/1",
    staffUsername: "synthetic",
    idempotencyKey: "synthetic-test",
    input: {
      expectedRevision: 0, platformId: "HOST", roomIds: ["TEST"],
      channelBookingId: "https://example.test/TEST", amount: 1, paymentMethod: "OTA",
    },
  }), { status: 400, code: "INVALID_CHANNEL_BOOKING_ID" });
});
