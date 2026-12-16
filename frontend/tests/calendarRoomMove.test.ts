import assert from "node:assert/strict";
import test from "node:test";
import { applyRoomMove, groupDestination, readMoveStays } from "../src/helpers/calendarRoomMove.ts";
import type { booking } from "../src/types/bookingTypes";

const move = {
  bookingId: "DEMO/MOVE",
  revision: 3,
  source: "A",
  target: "C",
  from: "2031-12-30",
  earliest: "2031-12-31",
  to: "2032-01-03",
};
const current = { from: move.from, to: move.to, roomIds: ["A", "B"] };
const later = { from: move.to, to: "2032-01-05", roomIds: ["D"] };
const stays = [current, later];
const record = {
  bookingId: move.bookingId,
  revision: 3,
  checkIn: new Date("2031-12-29T17:00:00Z"),
  checkOut: new Date(later.to),
  status: "checkedIn",
  roomStays: [later, { ...current, from: "2031-12-29T17:00:00Z" }],
} as booking;

test("resolve physical stay across Bangkok and UTC timestamps and reject stale or closed bookings", () => {
  assert.deepEqual(readMoveStays(record, move)?.stays, stays);
  assert.equal(readMoveStays({ ...record, revision: 4 }, move), null);
  assert.equal(readMoveStays({ ...record, status: "checkedOut" }, move), null);
  assert.equal(readMoveStays({ ...record, voided: true }, move), null);
  assert.equal(readMoveStays(record, { ...move, target: "B" }), null);
  assert.equal(readMoveStays(record, { ...move, from: "2031-12-31" }), null);
});

test("a scheduled bed move preserves the other bed, completed nights and the next stay", () => {
  const date = "2032-01-01";
  assert.deepEqual(applyRoomMove(stays, move, date, ["C", "B"]), [
    { ...current, to: date },
    { ...current, from: date, roomIds: ["C", "B"] },
    later,
  ]);
  assert.deepEqual(current.roomIds, ["A", "B"]);
  assert.equal(current.to, move.to);
});

test("reject past nights, checkout, duplicate destinations and loss of beds", () => {
  for (const date of [move.from, move.to]) {
    assert.equal(applyRoomMove(stays, move, date, ["C", "B"]), null);
  }
  for (const ids of [["C", "C"], ["C"], ["C", "D", "E"]]) {
    assert.equal(applyRoomMove(stays, move, move.earliest, ids), null);
  }
});

test("merge adjacent assignments with the same beds in either order", () => {
  const following = { ...later, roomIds: ["B", "C"] };
  assert.deepEqual(applyRoomMove([current, following], move, move.earliest, ["C", "B"]), [
    { ...current, to: move.earliest },
    { from: move.earliest, to: following.to, roomIds: ["C", "B"] },
  ]);
});

test("group alignment follows the grabbed bed and cannot wrap or span categories", () => {
  const rooms = ["A", "B", "C", "D", "E"].map((roomId) => ({
    roomId, category: "dorm" as const, capacity: roomId === "E" ? 2 : 1,
  }));
  const rows = [2, 3, 4, 5, 6];
  assert.deepEqual(groupDestination(rooms, ["B", "A"], move, rows), ["C", "D"]);
  assert.deepEqual(groupDestination(rooms, ["A", "B"], { ...move, source: "B" }, rows), ["B", "C"]);
  assert.equal(groupDestination(rooms, ["A", "D"], move, rows), null);
  assert.equal(groupDestination(rooms, ["A", "B"], { ...move, target: "D" }, rows), null);
  assert.equal(groupDestination(rooms, ["A", "B"], { ...move, target: "E" }, rows), null);
  assert.equal(groupDestination(rooms, ["A", "B"], move, [2, 3, 4, 6, 7]), null);
});
