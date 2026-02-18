/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import adminApi, {
  type AdminPriceRow,
  type MonitoringSnapshot,
  type TradingStatus,
} from "@/lib/api/admin";
import { extractErrorMessage, type ApiClientError } from "@/lib/api/client";
import useWsSubscription from "@/hooks/useWsSubscription";

interface UseAdminMonitoringResult {
  snapshot: MonitoringSnapshot | null;
  tradingStatus: TradingStatus | null;
  prices: Record<string, AdminPriceRow>;
  extensions: MonitoringSnapshot["extensions"] | null;
  recentOrders: any[];
  recentUsers: any[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export default function useAdminMonitoring(): UseAdminMonitoringResult {
  const [snapshot, setSnapshot] = useState<MonitoringSnapshot | null>(null);
  const [prices, setPrices] = useState<Record<string, AdminPriceRow>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchAll = useCallback(async (initial = false) => {
    try {
      initial ? setLoading(true) : setRefreshing(true);
      setError(null);

      const [monitoringRes, pricesRes] = await Promise.all([
        adminApi.getMonitoring(),
        adminApi.getPrices(),
      ]);

      if (monitoringRes.success && monitoringRes.data) {
        setSnapshot(monitoringRes.data);
      } else {
        setSnapshot(null);
        setError(monitoringRes.message || "دریافت داده مانیتورینگ ناموفق بود.");
      }

      if (pricesRes.success && pricesRes.data) {
        setPrices(pricesRes.data);
      } else {
        setPrices({});
      }
    } catch (err) {
      setSnapshot(null);
      setPrices({});
      setError(extractErrorMessage(err as ApiClientError));
    } finally {
      initial ? setLoading(false) : setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchAll(true);
  }, [fetchAll]);

  // Refresh lightweight snapshot when important WS events arrive
  useWsSubscription({
    types: [
      "order_updated",
      "global_trading_status_changed",
      "trading_status_changed",
      "product_trading_status_changed",
      "user_created",
      "user_updated",
      "system_alert",
    ],
    handler: useCallback(() => {
      fetchAll(false);
    }, [fetchAll]),
  });

  const tradingStatus = useMemo<TradingStatus | null>(() => {
    const t = snapshot?.trading as TradingStatus | undefined;
    if (!t) return null;
    if (typeof t.isOpen === "boolean") return t;
    if (typeof (t as any).trading_open === "boolean") {
      return {
        ...t,
        isOpen: Boolean((t as any).trading_open),
        changedAt: (t as any).changedAt || (t as any).changed_at || null,
        nextOpenAt: (t as any).nextOpenAt || (t as any).next_open_at || null,
      };
    }
    return null;
  }, [snapshot]);

  return {
    snapshot,
    tradingStatus,
    prices,
    extensions: snapshot?.extensions ?? null,
    recentOrders: snapshot?.recentOrders || [],
    recentUsers: snapshot?.recentUsers || [],
    loading,
    refreshing,
    error,
    refresh: () => fetchAll(false),
  };
}
