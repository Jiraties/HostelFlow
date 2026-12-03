type CacheEntry<T> = {
  data: T;
  fetchedAt: number;
};

const cacheStore = new Map<string, CacheEntry<unknown>>();
const inFlightStore = new Map<string, Promise<unknown>>();
const MAX_CACHE_ENTRIES = 120;

const pruneCacheIfNeeded = () => {
  if (cacheStore.size <= MAX_CACHE_ENTRIES) return;
  const oldestKey = cacheStore.keys().next().value;
  if (oldestKey !== undefined) {
    cacheStore.delete(oldestKey);
  }
};

export const peekCachedQuery = <T>(
  key: string,
  maxAgeMs: number,
): { data: T; fetchedAt: number; isFresh: boolean } | null => {
  const entry = cacheStore.get(key) as CacheEntry<T> | undefined;
  if (!entry) return null;
  const age = Date.now() - entry.fetchedAt;
  return {
    data: entry.data,
    fetchedAt: entry.fetchedAt,
    isFresh: age <= maxAgeMs,
  };
};

export const setCachedQuery = <T>(key: string, data: T): void => {
  cacheStore.delete(key);
  cacheStore.set(key, { data, fetchedAt: Date.now() });
  pruneCacheIfNeeded();
};

/**
 * Deduplicates concurrent read-only GET queries and caches successful results.
 * Never caches rejected promises and never retries non-idempotent requests.
 */
export const fetchCachedQuery = async <T>(
  key: string,
  fetcher: () => Promise<T>,
  options: { ttlMs?: number; force?: boolean } = {},
): Promise<T> => {
  const { ttlMs = 60_000, force = false } = options;

  if (!force) {
    const existing = peekCachedQuery<T>(key, ttlMs);
    if (existing?.isFresh) {
      return existing.data;
    }
    const pending = inFlightStore.get(key) as Promise<T> | undefined;
    if (pending) {
      return pending;
    }
  }

  const request = (async () => {
    const data = await fetcher();
    setCachedQuery(key, data);
    return data;
  })().finally(() => {
    if (inFlightStore.get(key) === request) {
      inFlightStore.delete(key);
    }
  });

  inFlightStore.set(key, request);
  return request;
};

/**
 * Quietly prefetches a predictable next read-only query if not fresh or in-flight.
 */
export const prefetchCachedQuery = <T>(
  key: string,
  fetcher: () => Promise<T>,
  options: { ttlMs?: number } = {},
): void => {
  const { ttlMs = 60_000 } = options;
  const existing = peekCachedQuery<T>(key, ttlMs);
  if (existing?.isFresh || inFlightStore.has(key)) return;

  void fetchCachedQuery(key, fetcher, { ttlMs }).catch(() => {
    // Silent background prefetch failure — real navigation will fetch & surface errors if needed.
  });
};

export const invalidateQueryCache = (prefix?: string): void => {
  if (!prefix) {
    cacheStore.clear();
    inFlightStore.clear();
    return;
  }

  for (const key of cacheStore.keys()) {
    if (key.startsWith(prefix)) {
      cacheStore.delete(key);
    }
  }
};

export const invalidateOperationalCaches = (): void => {
  invalidateQueryCache("analytics:");
  invalidateQueryCache("calendar:");
  invalidateQueryCache("finance-breakdown:");
  invalidateQueryCache("cash-position:");
  invalidateQueryCache("search-bootstrap:");
};
