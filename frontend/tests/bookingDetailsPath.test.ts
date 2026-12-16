import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { bookingDetailsPath, bookingIdSegment } from "../src/helpers/bookingPaths.ts";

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

test("booking actions preserve reserved characters and literal percent escapes", () => {
  const reference = "TEST/ห้อง 1?x=1#note%2F";
  const segment = bookingIdSegment(reference);
  for (const path of [
    `/bookings/checkIn/${segment}`,
    `/bookings/cancelBooking/${segment}`,
    `/bookings/manageRoomStays/${segment}`,
    `/bookings/${segment}/extensions`,
  ]) {
    const url = new URL(path, "https://example.test");
    assert.equal(url.search, "");
    assert.equal(url.hash, "");
    const parts = url.pathname.split("/");
    assert.equal(parts.length, 4);
    assert.ok(parts.some((part) => decodeURIComponent(part) === reference));
  }
});

test("missing and dot-only path segments cannot target another route", () => {
  for (const invalid of [undefined, "", ".", ".."]) {
    assert.throws(() => bookingIdSegment(invalid), /Invalid booking reference/);
  }
});

test("booking screens use the segment encoder in their actual request URLs", () => {
  const actions = [
    ["features/bookings/CheckIn", "checkIn"],
    ["features/bookings/Cancellation", "cancelBooking"],
    ["features/bookings/roomStayApi", "manageRoomStays", "ts"],
    ["features/bookings/AddBooking", "editBooking"],
    ["features/bookings/CheckOut", "checkOut"],
    ["components/ConfirmationModal", "removeBooking"],
  ];
  for (const [component, action, extension = "tsx"] of actions) {
    const source = readFileSync(new URL(`../src/${component}.${extension}`, import.meta.url), "utf8");
    assert.ok(source.includes("/bookings/" + action + "/${bookingIdSegment("), action);
  }
  const extension = readFileSync(
    new URL("../src/features/bookings/ExtendBooking.tsx", import.meta.url), "utf8",
  );
  assert.ok(extension.includes("/bookings/${bookingIdSegment(booking.bookingId)}/extensions"));
});
