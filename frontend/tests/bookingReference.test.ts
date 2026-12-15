import assert from "node:assert/strict";
import { test } from "node:test";
import { bookingReferenceError } from "../src/helpers/bookingReference.ts";
import { bookingReferenceError as apiError } from "../../api/src/helpers/bookingReference.ts";
import { bookingReferenceWarning } from "../src/helpers/bookingReferenceFormats.ts";

test("both entry points reject pasted details, unsafe text and missing IDs", () => {
  for (const value of [
    undefined, null, 123, {}, "", "   ", ".", "..", "---", "A".repeat(65),
    "Guest name: TEST", "123\n456", "TEST\u200B123", "https://example.test/abc",
    "www.example.test", "booking.com/TEST", "test@example.test",
  ]) {
    assert.ok(bookingReferenceError(value));
    assert.equal(apiError(value), bookingReferenceError(value));
  }
});

test("a compact reference can contain punctuation, Unicode or leading zeros", () => {
  for (const value of ["0012345678", " TEST/1 ", "TEST?A#B", "TEST%2F", "ห้อง-01", "A".repeat(64)]) {
    assert.equal(bookingReferenceError(value), undefined);
    assert.equal(apiError(value), undefined);
  }
});

test("platform guidance accepts typical shapes and warns without blocking exceptions", () => {
  for (const [platform, id] of [
    ["BOOK", "0000000001"], ["BOOK", "000000001"],
    ["AGOD", "000000001"], ["AGOD", "0000000001"],
    ["HOST", "000000-00000001"], ["HOST", "000000-000000001"],
    ["TRAV", "00000000000001"], ["WALK", "000000000001"],
  ] as const) {
    assert.equal(bookingReferenceWarning(platform, id), undefined);
    assert.ok(bookingReferenceWarning(platform, "TEST/1"));
  }
  assert.ok(bookingReferenceWarning("BOOK", "000000-000000001"));
  assert.equal(bookingReferenceWarning("", "TEST/1"), undefined);
});
