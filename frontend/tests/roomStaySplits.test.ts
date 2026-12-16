import assert from "node:assert/strict";
import { test } from "node:test";
import {
  roomChangeBounds,
  setRoomChangeDate,
  splitLastStay,
} from "../src/helpers/roomStaySplits.ts";

const today = "2031-12-10";
const checkout = "2032-01-10";
const past = { from: "2031-12-06", to: today, roomIds: ["demo-a"] };
const current = { ...past, from: today, to: checkout };
const empty = { from: "", to: "", roomIds: [] as string[] };

test("a 31-night extension can split from either side without unlocking past nights", () => {
  const draft = splitLastStay([past, current], empty);
  assert.equal(draft[1].to, "");
  assert.equal(draft[2].from, "");
  assert.equal(draft[2].to, checkout);
  for (const index of [0, 1, 3])
    assert.ok(roomChangeBounds(draft, index, today).disabled);
  assert.deepEqual(roomChangeBounds(draft, 2, today), {
    disabled: false,
    min: "2031-12-11",
    max: "2032-01-09",
  });
  const first = setRoomChangeDate(draft, 2, "2031-12-12");
  const second = setRoomChangeDate(
    splitLastStay(first, empty),
    3,
    "2032-01-09",
  );
  assert.deepEqual(
    second.map(({ from, to }) => [from, to]),
    [
      [past.from, today],
      [today, "2031-12-12"],
      ["2031-12-12", "2032-01-09"],
      ["2032-01-09", checkout],
    ],
  );
  assert.equal(second[0], past);
  assert.equal(current.to, checkout);
});

test("multiple blank dates reserve space for each move", () => {
  const draft = splitLastStay(splitLastStay([current], empty), empty);
  assert.equal(roomChangeBounds(draft, 1).max, "2032-01-08");
  assert.equal(roomChangeBounds(draft, 2).min, "2031-12-12");
});

test("one night cannot split and an authorized historical boundary remains editable", () => {
  const draft = splitLastStay([{ ...current, from: "2032-01-09" }], empty);
  assert.ok(roomChangeBounds(draft, 1, today).disabled);
  assert.equal(roomChangeBounds([past, current], 1).disabled, false);
});
