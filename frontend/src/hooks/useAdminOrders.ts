"use client";

import { useCallback, useEffect, useState } from "react";

import { adminApi } from "@/lib/api/admin";
import { extractErrorMessage, type ApiClientError } from "@/lib/api/client";
import type { AdminOrdersFilter } from "@/lib/api/types/admin";
import type { Order } from "@/lib/api/types/orders";
import useWsSubscription from "@/hooks/useWsSubscription";

interface UseAdminOrdersResult {
  orders: Order[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refresh: (params?: AdminOrdersFilter) => Promise<void>;
}

/**
 * دریافت سفارش‌ها برای پنل ادمین
 */
export default function useAdminOrders(
  initialParams: AdminOrdersFilter = {}
): UseAdminOrdersResult {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchOrders = useCallback(
    async (params?: AdminOrdersFilter, isInitial = false) => {
      const mergedParams: AdminOrdersFilter = {
        page: 1,
        limit: initialParams.limit ?? 50,
        ...initialParams,
        ...params,
      };

      try {
        isInitial ? setLoading(true) : setRefreshing(true);
        setError(null);

        const response = await adminApi.getOrders(mergedParams);
        const payload = response.data;
        const items =
          (payload as { orders?: Order[] })?.orders ||
          (payload as { items?: Order[] })?.items ||
          (Array.isArray(payload) ? payload : []);

        if (response.success && items.length >= 0) {
          setOrders(items as Order[]);
          if (!items.length) {
            setError("سفارشی یافت نشد.");
          }
        } else {
          setOrders([]);
          const msg =
            (response as unknown as { message?: string })?.message ||
            "دریافت سفارش‌ها با خطا مواجه شد.";
          setError(msg);
        }
      } catch (err) {
        setOrders([]);
        setError(extractErrorMessage(err as ApiClientError));
      } finally {
        isInitial ? setLoading(false) : setRefreshing(false);
      }
    },
    [initialParams]
  );

  useEffect(() => {
    fetchOrders(initialParams, true);
  }, [fetchOrders, initialParams]);

  // Refresh list when backend pushes order events over WS
  useWsSubscription({
    types: ["order_updated", "order_created"],
    handler: useCallback(() => {
      fetchOrders(initialParams, false);
    }, [fetchOrders, initialParams]),
  });

  const refresh = (params?: AdminOrdersFilter) => fetchOrders(params, false);

  return { orders, loading, refreshing, error, refresh };
}
