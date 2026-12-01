import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { API_URL } from "../config/api";
import { getApiErrorMessage } from "../helpers/apiErrorMessage";
import type { AnalyticsQuery, AnalyticsResponse } from "../types/analytics";

export const useAnalytics = (query: AnalyticsQuery, enabled: boolean) => {
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);

  const { startDate, endDate, compare, preset } = query;

  const refresh = useCallback(async () => {
    if (!enabled) return;
    setRefreshTick((tick) => tick + 1);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();

    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const response = await axios.get<AnalyticsResponse>(`${API_URL}/bookings/analytics`, {
          params: { startDate, endDate, compare, preset },
          withCredentials: true,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setData(response.data);
      } catch (cause) {
        if (controller.signal.aborted) return;
        setError(getApiErrorMessage(cause, "ไม่สามารถโหลดข้อมูล Analytics ได้"));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    void load();
    return () => controller.abort();
  }, [enabled, startDate, endDate, compare, preset, refreshTick]);

  const matchesActiveQuery =
    data?.period?.requestedStartDate === startDate &&
    data?.period?.requestedEndDate === endDate &&
    data?.period?.compare === compare;

  return {
    data: enabled && matchesActiveQuery ? data : null,
    loading: enabled && loading,
    error,
    refresh,
  };
};
