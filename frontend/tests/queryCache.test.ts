import test from "node:test";
import assert from "node:assert/strict";
import {
  calendarQueryKey,
  fetchCachedQuery,
  invalidateCalendarQueries,
  invalidateOperationalCaches,
  invalidateQueryCache,
  peekCachedQuery,
  prefetchCachedQuery,
} from "../src/helpers/queryCache.ts";

test("fetchCachedQuery deduplicates concurrent in-flight requests", async () => {
  invalidateQueryCache();
  let calls = 0;
  let resolveFetch!: (value: { ok: boolean }) => void;

  const fetcher = () => {
    calls += 1;
    return new Promise<{ ok: boolean }>((resolve) => {
      resolveFetch = resolve;
    });
  };

  const p1 = fetchCachedQuery("analytics:2026-11", fetcher, { ttlMs: 60_000 });
  const p2 = fetchCachedQuery("analytics:2026-11", fetcher, { ttlMs: 60_000 });

  assert.equal(calls, 1);
  resolveFetch({ ok: true });

  const [r1, r2] = await Promise.all([p1, p2]);
  assert.deepEqual(r1, { ok: true });
  assert.deepEqual(r2, { ok: true });

  const cached = peekCachedQuery<{ ok: boolean }>("analytics:2026-11", 60_000);
  assert.equal(cached?.isFresh, true);
  assert.deepEqual(cached?.data, { ok: true });
});

test("fetchCachedQuery does not cache failed requests", async () => {
  invalidateQueryCache();
  let calls = 0;

  await assert.rejects(
    () =>
      fetchCachedQuery(
        "analytics:fail",
        async () => {
          calls += 1;
          throw new Error("Network failure");
        },
        { ttlMs: 60_000 },
      ),
    /Network failure/,
  );

  assert.equal(peekCachedQuery("analytics:fail", 60_000), null);

  const recovered = await fetchCachedQuery(
    "analytics:fail",
    async () => {
      calls += 1;
      return { recovered: true };
    },
    { ttlMs: 60_000 },
  );

  assert.equal(calls, 2);
  assert.deepEqual(recovered, { recovered: true });
});

test("invalidateOperationalCaches clears analytics/calendar/finance prefixes only", async () => {
  invalidateQueryCache();
  await fetchCachedQuery("analytics:2026-12", async () => 1);
  await fetchCachedQuery("calendar:2026:11", async () => 2);
  await fetchCachedQuery("finance-breakdown:monthly", async () => 3);
  await fetchCachedQuery("other:static", async () => 4);

  invalidateOperationalCaches();

  assert.equal(peekCachedQuery("analytics:2026-12", 60_000), null);
  assert.equal(peekCachedQuery("calendar:2026:11", 60_000), null);
  assert.equal(peekCachedQuery("finance-breakdown:monthly", 60_000), null);
  assert.equal(peekCachedQuery<number>("other:static", 60_000)?.data, 4);
});

test("prefetchCachedQuery silently swallows errors and populates cache on success", async () => {
  invalidateQueryCache();
  let calls = 0;

  prefetchCachedQuery("calendar:2026:10", async () => {
    calls += 1;
    throw new Error("Silent prefetch error");
  });

  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(calls, 1);
  assert.equal(peekCachedQuery("calendar:2026:10", 60_000), null);

  prefetchCachedQuery("calendar:2026:10", async () => {
    calls += 1;
    return ["room-1"];
  });

  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(calls, 2);
  assert.deepEqual(peekCachedQuery<string[]>("calendar:2026:10", 60_000)?.data, [
    "room-1",
  ]);
});

test("calendar mutations refresh affected months and discard pending snapshots", async () => {
  invalidateQueryCache();
  const october = calendarQueryKey(2026, 9);
  const november = calendarQueryKey(2026, 10);
  const december = calendarQueryKey(2026, 11);
  const february = calendarQueryKey(2026, 1);
  for (const key of [october, november, december, february]) {
    await fetchCachedQuery(key, async () => "cached");
  }

  let finishOldRequest!: (value: string) => void;
  const oldRequest = fetchCachedQuery(october, () => new Promise<string>((resolve) => {
    finishOldRequest = resolve;
  }), { force: true });

  invalidateCalendarQueries({ from: "2026-10-30", to: "2026-12-01" });
  assert.equal(peekCachedQuery(october, 60_000), null);
  assert.equal(peekCachedQuery(november, 60_000), null);
  assert.equal(peekCachedQuery(december, 60_000)?.data, "cached");
  assert.equal(peekCachedQuery(february, 60_000)?.data, "cached");
  assert.equal(await fetchCachedQuery(october, async () => "updated"), "updated");

  finishOldRequest("before mutation");
  await oldRequest;
  assert.equal(peekCachedQuery(october, 60_000)?.data, "updated");
});
