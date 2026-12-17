import assert from "node:assert/strict";
import test from "node:test";
import { offerDashboardCount, openingDashboardCount } from "../src/helpers/reviewQueue.ts";

test("opening count shares both complete lists for the same account only", async () => {
  offerDashboardCount("demo", Promise.resolve({
    data: { lateCheckIns: [{}], lateCheckOuts: [{}, {}] },
  }));
  assert.equal(openingDashboardCount("other"), undefined);
  assert.equal(await openingDashboardCount("demo"), 3);
  assert.equal(openingDashboardCount("demo"), undefined);
});

test("failed lists signal fallback without clearing a later in-flight count", async () => {
  offerDashboardCount("demo", Promise.reject(new Error("offline")));
  const first = openingDashboardCount("demo");
  let complete!: () => void;
  offerDashboardCount("demo", new Promise(resolve => {
    complete = () => resolve({ data: { lateCheckIns: [], lateCheckOuts: [] } });
  }));
  assert.equal(await first, null);
  const second = openingDashboardCount("demo");
  complete();
  assert.equal(await second, 0);
});
