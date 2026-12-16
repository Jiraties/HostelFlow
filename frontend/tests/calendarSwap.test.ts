import assert from "node:assert/strict";
import test from "node:test";
import { projectSwapBar, swapTargetAt } from "../src/helpers/calendarSwap.ts";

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
