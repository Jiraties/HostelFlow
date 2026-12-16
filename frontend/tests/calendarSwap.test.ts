import assert from "node:assert/strict";
import test from "node:test";
import { projectSavedMoves, projectSwapBar, swapTargetAt } from "../src/helpers/calendarSwap.ts";

const leg = { oldRoom: "S1", newRoom: "S2", from: "2031-12-31", to: "2032-01-02" };

test("the night under the pointer selects the guest even on a busy row", () => {
  const start = "2031-12-29", end = "2032-01-04";
  const bar = (bookingId: string, from: string, to: string) =>
    ({ bookingId, from, to, move: { revision: 0, from, to } });
  const first = bar("first", "2031-12-30", leg.from);
  const second = bar("second", leg.from, leg.to);
  const row = { bookings: [second, first] };
  const at = (date?: string) => swapTargetAt(row, "source", start, end, date);
  assert.equal(at(first.from), first);
  assert.equal(at(first.to), second);
  assert.equal(at(start), undefined);
  assert.equal(at(second.to), undefined);
  assert.equal(at(), undefined);
  assert.equal(swapTargetAt(row, "source", leg.from, end, first.from), undefined);
  assert.equal(swapTargetAt(row, "source", start, leg.from, second.from), undefined);
  assert.equal(swapTargetAt(row, "first", start, end, first.from), undefined);
});

test("a single eligible guest is never a fallback for a gap, a block or a held booking", () => {
  const from = "2031-12-30", to = "2032-01-03";
  const bar = { bookingId: "guest", from: leg.from, to: leg.to, move: { from, to, revision: 0 } };
  const row = { bookings: [bar] };
  assert.equal(swapTargetAt(row, "source", from, to, from), undefined);
  assert.equal(swapTargetAt({ ...row, blocks: [leg] }, "source", from, to, leg.from), undefined);
  const held = { bookingId: "held", from, to: leg.from };
  assert.equal(swapTargetAt({ bookings: [bar, held] }, "source", from, to, from), undefined);
  assert.equal(swapTargetAt({ bookings: [bar, bar] }, "source", from, to, leg.from), undefined);
});

test("swap only the overlap, including the last night of the month", () => {
  const bar = { from: "2031-12-29T17:00:00Z", to: "2032-01-03" };
  assert.deepEqual(projectSwapBar("S1", bar, [leg]), [
    { roomId: "S1", from: "2031-12-30", to: leg.from, changed: false },
    { roomId: "S2", from: leg.from, to: leg.to, changed: true },
    { roomId: "S1", from: leg.to, to: bar.to, changed: false },
  ]);
  assert.deepEqual(projectSwapBar("S3", bar, [leg]), [
    { roomId: "S3", from: "2031-12-30", to: bar.to, changed: false },
  ]);
});

test("preview respects commercial slices and excludes checkout", () => {
  const bar = { from: "2032-01-01", to: leg.to };
  assert.deepEqual(projectSwapBar("S1", bar, [leg]), [{ ...bar, roomId: "S2", changed: true }]);
  const next = { from: leg.to, to: "2032-01-05" };
  assert.deepEqual(projectSwapBar("S1", next, [leg]), [{ ...next, roomId: "S1", changed: false }]);
});

test("confirmed swap fallback moves each bar once, preserving dates, adjacent stays and other beds", () => {
  const a = { bookingId: "a", from: "2031-12-30", to: "2032-01-03", move: true };
  const b = { bookingId: "b", from: leg.from, to: leg.to, move: true };
  const rooms = [
    { roomId: "S1", bookings: [a] },
    { roomId: "S2", bookings: [b] },
    { roomId: "S3", bookings: [a] },
  ];
  const result = projectSavedMoves(rooms, [
    { bookingId: "a", legs: [leg] },
    { bookingId: "b", legs: [{ ...leg, oldRoom: "S2", newRoom: "S1" }] },
  ]);
  const date = (value: string | Date) => new Date(value).toISOString().slice(0, 10);
  assert.deepEqual(result.map(row => row.bookings.map(bar =>
    [bar.bookingId, date(bar.from), date(bar.to), bar.move])), [
    [["a", a.from, leg.from, undefined], ["a", leg.to, a.to, undefined], ["b", leg.from, leg.to, undefined]],
    [["a", leg.from, leg.to, undefined]],
    [["a", a.from, a.to, undefined]],
  ]);
  assert.equal(rooms[0].bookings[0].move, true);
});

test("confirmed group move fallback preserves unrelated bookings and can project a return", () => {
  const rooms = ["S1", "S2", "S3", "S4"].map((roomId, i) => ({
    roomId, bookings: [{ bookingId: i < 2 ? "group" : "other", from: i < 2 ? leg.from : leg.to, to: i < 2 ? leg.to : "2032-01-04" }],
  }));
  const legs = [{ ...leg, newRoom: "S3" }, { ...leg, oldRoom: "S2", newRoom: "S4" }];
  const after = projectSavedMoves(rooms, [{ bookingId: "group", legs }]);
  assert.deepEqual(after.map(r => r.bookings.length), [0, 0, 2, 2]);
  const restored = projectSavedMoves(after, [{ bookingId: "group", legs: legs.map(l => ({
    ...l, oldRoom: l.newRoom, newRoom: l.oldRoom,
  })) }]);
  assert.deepEqual(restored.map(r => r.bookings.map(b => b.bookingId)), [["group"], ["group"], ["other"], ["other"]]);
});
