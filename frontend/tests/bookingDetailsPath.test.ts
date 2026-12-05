import assert from "node:assert/strict";
import { test } from "node:test";
import { bookingDetailsPath } from "../src/helpers/bookingDetailsPath.ts";

test("booking details encode a slash-containing reference as a single path segment", () => {
  assert.equal(
    bookingDetailsPath("SYNTHETIC/BOOKING-123"),
    "/bookings/getBookingById/SYNTHETIC%2FBOOKING-123",
  );
});

test("booking details preserve plain references in the request path", () => {
  assert.equal(
    bookingDetailsPath("SYNTHETIC-BOOKING-123"),
    "/bookings/getBookingById/SYNTHETIC-BOOKING-123",
  );
});
