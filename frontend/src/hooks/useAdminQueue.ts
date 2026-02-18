"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import adminApi, {
  type QueueItem,
  type QueueProcessingItem,
  type QueueStatus,
} from "@/lib/api/admin";
import { extractErrorMessage, type ApiClientError } from "@/lib/api/client";
import type { WsEventType } from "@/lib/websocket/types";

import useWsSubscription from "./useWsSubscription";

export type AdminQueueRow = {
  order_id: string;
  user_id: number;
  full_name?: string | null;
  product_type: string;
  amount: number;
  total_price: number;
  website?: string;
  state: "processing" | "queued";
  timestamp: number;
  extensionId?: string;
};

interface UseAdminQueueResult {
  status: QueueStatus | null;
  rows: AdminQueueRow[];
  loading: boolean;
  refreshing: boolean;
  clearing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  clearQueue: () => Promise<void>;
}

const WS_TRIGGER_TYPES: WsEventType[] = ["order_created", "order_updated", "system_alert"];

export default function useAdminQueue(): UseAdminQueueResult {
  const [status, setStatus] = useState<QueueStatus | null>(null);
  const [rows, setRows] = useState<AdminQueueRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wsCooldownRef = useRef(0);
  const requestIdRef = useRef(0);
  const loadingOwnerRef = useRef<number | null>(null);
  const refreshOwnerRef = useRef<number | null>(null);

  const fetchAll = useCallback(async (mode: "initial" | "refresh") => {
    const requestId = ++requestIdRef.current;
    try {
      if (mode === "initial") {
        loadingOwnerRef.current = requestId;
        setLoading(true);
      } else {
        refreshOwnerRef.current = requestId;
        setRefreshing(true);
      }
      setError(null);

      const [statusRes, itemsRes, processingRes] = await Promise.all([
        adminApi.getQueueStatus(),
        adminApi.getQueueItems({ page: 1, limit: 100 }),
        adminApi.getQueueProcessing({ page: 1, limit: 100 }),
      ]);

      if (requestId !== requestIdRef.current) return;

      if (statusRes.success && statusRes.data) {
        setStatus(statusRes.data);
      } else {
        setStatus(null);
        setError(statusRes.message || "دریافت وضعیت صف ناموفق بود.");
      }

      const queueItems: QueueItem[] =
        itemsRes.success && itemsRes.data ? itemsRes.data.items || [] : [];
      const processingItems: QueueProcessingItem[] =
        processingRes.success && processingRes.data ? processingRes.data.items || [] : [];

      if (!itemsRes.success) {
        setError(itemsRes.message || "دریافت آیتم‌های صف ناموفق بود.");
      }

      if (!processingRes.success) {
        setError(processingRes.message || "دریافت سفارش‌های در حال پردازش ناموفق بود.");
      }

      const combined: AdminQueueRow[] = [
        ...processingItems.map((item) => ({
          order_id: item.order_id,
          user_id: item.user_id,
          full_name: item.full_name ?? null,
          product_type: item.product_type,
          amount: item.amount,
          total_price: item.total_price,
          website: item.website,
          extensionId: item.extensionId,
          state: "processing" as const,
          timestamp: item.startedAt || item.queued_at || Date.now(),
        })),
        ...queueItems.map((item) => ({
          order_id: item.order_id,
          user_id: item.user_id,
          full_name: item.full_name ?? null,
          product_type: item.product_type,
          amount: item.amount,
          total_price: item.total_price,
          website: item.website,
          state: "queued" as const,
          timestamp: item.queued_at || Date.now(),
        })),
      ].sort((a, b) => b.timestamp - a.timestamp);

      setRows(combined);
    } catch (err) {
      setStatus(null);
      setRows([]);
      setError(extractErrorMessage(err as ApiClientError));
    } finally {
      if (mode === "initial") {
        if (loadingOwnerRef.current === requestId) {
          setLoading(false);
          loadingOwnerRef.current = null;
        }
      } else if (refreshOwnerRef.current === requestId) {
        setRefreshing(false);
        refreshOwnerRef.current = null;
      }
    }
  }, []);

  useEffect(() => {
    fetchAll("initial");
  }, [fetchAll]);

  const refresh = useCallback(() => fetchAll("refresh"), [fetchAll]);

  useWsSubscription({
    types: WS_TRIGGER_TYPES,
    handler: useCallback(() => {
      const now = Date.now();
      if (now - wsCooldownRef.current < 1500) return; // avoid over-fetching on bursts
      wsCooldownRef.current = now;
      fetchAll("refresh");
    }, [fetchAll]),
  });

  const clearQueue = useCallback(async () => {
    setClearing(true);
    setError(null);
    try {
      const res = await adminApi.clearQueue();
      if (!res.success) {
        setError(res.message || "پاکسازی صف ناموفق بود.");
      } else {
        await fetchAll("refresh");
      }
    } catch (err) {
      setError(extractErrorMessage(err as ApiClientError));
    } finally {
      setClearing(false);
    }
  }, [fetchAll]);

  return {
    status,
    rows,
    loading,
    refreshing,
    clearing,
    error,
    refresh,
    clearQueue,
  };
}
