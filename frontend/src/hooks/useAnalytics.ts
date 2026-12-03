import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { API_URL } from "../config/api";
import { getApiErrorMessage } from "../helpers/apiErrorMessage";
import {
  fetchCachedQuery,
  peekCachedQuery,
  prefetchCachedQuery,
} from "../helpers/queryCache";
import type { AnalyticsQuery, AnalyticsResponse } from "../types/analytics";

const ANALYTICS_TTL_MS = 60_000;

export const analyticsQueryKey = ({
  startDate,
  endDate,
  compare,
  preset,
}: AnalyticsQuery) => `analytics:${startDate}:${endDate}:${compare}:${preset}`;

const requestAnalytics = async (
  query: AnalyticsQuery,
  signal?: AbortSignal,
): Promise<AnalyticsResponse> => {
  const response = await axios.get<AnalyticsResponse>(
    `${API_URL}/bookings/analytics`,
    {
      params: {
        startDate: query.startDate,
        endDate: query.endDate,
        compare: query.compare,
        preset: query.preset,
      },
      withCredentials: true,
      signal,
    },
  );
  return response.data;
};

export const prefetchAnalyticsQuery = (query: AnalyticsQuery) => {
  const key = analyticsQueryKey(query);
  prefetchCachedQuery(key, () => requestAnalytics(query), {
    ttlMs: ANALYTICS_TTL_MS,
  });
};

export const useAnalytics = (query: AnalyticsQuery, enabled: boolean) => {
  const { startDate, endDate, compare, preset } = query;
  const activeKey = analyticsQueryKey(query);
  const cachedInitial = enabled
    ? peekCachedQuery<AnalyticsResponse>(activeKey, ANALYTICS_TTL_MS)?.data ?? null
    : null;

  const [data, setData] = useState<AnalyticsResponse | null>(cachedInitial);
  const [loading, setLoading] = useState(enabled && !cachedInitial);
  const [error, setError] = useState("");
  const requestIdRef = useRef(0);

  const loadQuery = useCallback(
    async (options: { force?: boolean } = {}) => {
      if (!enabled) return;
      const { force = false } = options;
      const key = analyticsQueryKey({ startDate, endDate, compare, preset });

      if (!force) {
        const cached = peekCachedQuery<AnalyticsResponse>(key, ANALYTICS_TTL_MS);
        if (cached) {
          setData(cached.data);
          setError("");
          if (cached.isFresh) {
            setLoading(false);
            return cached.data;
          }
        }
      }

      const requestId = ++requestIdRef.current;

      setLoading(true);
      setError("");

      try {
        const result = await fetchCachedQuery<AnalyticsResponse>(
          key,
          () => requestAnalytics({ startDate, endDate, compare, preset }),
          { ttlMs: ANALYTICS_TTL_MS, force },
        );
        if (requestIdRef.current !== requestId) {
          return result;
        }
        setData(result);
        setLoading(false);
        return result;
      } catch (cause) {
        if (axios.isCancel(cause) || requestIdRef.current !== requestId) {
          return;
        }
        const message = getApiErrorMessage(cause, "ไม่สามารถโหลดข้อมูล Analytics ได้");
        setError(message);
        setLoading(false);
        if (force) {
          throw new Error(message);
        }
      }
    },
    [enabled, startDate, endDate, compare, preset],
  );

  useEffect(() => {
    if (!enabled) return;
    const timer = window.setTimeout(() => {
      void loadQuery();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      requestIdRef.current += 1;
    };
  }, [enabled, loadQuery]);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    await loadQuery({ force: true });
  }, [enabled, loadQuery]);

  const cachedForActive = enabled
    ? peekCachedQuery<AnalyticsResponse>(activeKey, ANALYTICS_TTL_MS)
    : null;
  const displayedData = enabled ? (cachedForActive?.data ?? data) : null;

  const matchesActiveQuery = Boolean(
    displayedData &&
      displayedData.period?.requestedStartDate === startDate &&
      displayedData.period?.requestedEndDate === endDate &&
      displayedData.period?.compare === compare,
  );

  const isInitialLoading = enabled && loading && !displayedData;
  const isRefreshing = enabled && (loading || (Boolean(displayedData) && !matchesActiveQuery));
  const isStalePeriod = Boolean(displayedData) && !matchesActiveQuery;

  return {
    data: displayedData,
    loading: enabled && loading,
    isInitialLoading,
    isRefreshing,
    isStalePeriod,
    error,
    refresh,
    prefetch: prefetchAnalyticsQuery,
  };
};
