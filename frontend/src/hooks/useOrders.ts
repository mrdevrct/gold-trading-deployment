"use client";

import { useCallback, useEffect, useState } from "react";

import { ordersApi } from "@/lib/api/endpoints";
import { extractErrorMessage, type ApiClientError } from "@/lib/api/client";
import type { OrdersFilter, Order } from "@/lib/api/types/orders";
import useWsSubscription from "@/hooks/useWsSubscription";

interface UseOrdersResult {
  orders: Order[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refresh: (params?: OrdersFilter) => Promise<void>;
}

/**
 * هوک دریافت سفارش‌های کاربر (dashboard معمولی)
 */
export default function useOrders(
  initialParams: OrdersFilter = {}
): UseOrdersResult {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchOrders = useCallback(
    async (params?: OrdersFilter, isInitial = false) => {
      try {
        if (isInitial) {
          setLoading(true);
        } else {
          setRefreshing(true);
        }
        setError(null);

        const res = await ordersApi.getAll(params || initialParams);
        const payload = res?.data;
        const items =
          (payload as { orders?: Order[] })?.orders ||
          (payload as { items?: Order[] })?.items ||
          (Array.isArray(payload) ? payload : []);

        if (res.success && items.length >= 0) {
          setOrders(items as Order[]);
          if (!items.length) setError("سفارشی یافت نشد.");
        } else {
          setOrders([]);
          setError("دریافت سفارش‌ها با خطا مواجه شد.");
        }
      } catch (err) {
        setOrders([]);
        setError(extractErrorMessage(err as ApiClientError));
      } finally {
        if (isInitial) {
          setLoading(false);
        } else {
          setRefreshing(false);
        }
      }
    },
    [initialParams]
  );

  useEffect(() => {
    fetchOrders(initialParams, true);
  }, [fetchOrders, initialParams]);

  // Refresh on server-pushed order events (created/updated)
  useWsSubscription({
    types: ["order_updated", "order_created"],
    handler: useCallback(() => {
      fetchOrders(initialParams, false);
    }, [fetchOrders, initialParams]),
  });

  const refresh = (params?: OrdersFilter) => fetchOrders(params, false);

  return { orders, loading, refreshing, error, refresh };
}
