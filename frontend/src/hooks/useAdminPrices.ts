"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import adminApi, { type AdminBestPrice, type AdminPriceRow } from "@/lib/api/admin";
import useWsSubscription from "@/hooks/useWsSubscription";
import type { WsMessage } from "@/lib/websocket/types";
import { useWsStore } from "@/store/wsStore";

export type AdminPriceWithProduct = AdminPriceRow & { product: string };
type UpsertInput = {
  productType: string;
  value: number;
  meta?: Record<string, unknown>;
};

const RESYNC_THROTTLE_MS = 3000;

const normalizeTimestamp = (ts: unknown): number => {
  if (typeof ts === "number" && Number.isFinite(ts)) return ts;
  if (typeof ts === "string") {
    const parsed = new Date(ts).getTime();
    if (Number.isFinite(parsed)) return parsed;
  }
  return Date.now();
};

const serializeRawData = (value: unknown): string | undefined => {
  if (value === undefined) return undefined;
  if (value === null) return "null";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
};

const getBestSource = (row?: AdminPriceRow | null) =>
  row?.sources?.find((s) => s?.is_best_price) || row?.sources?.[0];

interface UseAdminPricesResult {
  prices: AdminPriceWithProduct[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  fetchPrices: (initial?: boolean, opts?: { silent?: boolean }) => Promise<void>;
  refreshPrices: () => Promise<void>;
  upsertPrice: (productType: string, value: number, meta?: Record<string, unknown>) => void;
}

export default function useAdminPrices(): UseAdminPricesResult {
  const [priceMap, setPriceMap] = useState<Record<string, AdminPriceWithProduct>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wsStatus = useWsStore((state) => state.status);
  const lastSeqRef = useRef<number | null>(null);
  const lastResyncAtRef = useRef(0);

  const prices = useMemo(() => Object.values(priceMap), [priceMap]);

  const fetchPrices = useCallback(
    async (initial = false, opts?: { silent?: boolean }) => {
      const silent = Boolean(opts?.silent);
      if (!silent) {
        if (initial) {
          setLoading(true);
        } else {
          setRefreshing(true);
        }
      }
      setError(null);
      try {
        const res = await adminApi.getPrices();
        if (res.success && res.data) {
          const nextMap = Object.entries(res.data).reduce<
            Record<string, AdminPriceWithProduct>
          >((acc, [product, row]) => {
            acc[product] = { product, ...row };
            return acc;
          }, {});
          setPriceMap(nextMap);
        } else {
          setPriceMap({});
          setError(res.message || "دریافت قیمت‌ها ناموفق بود");
        }
      } catch {
        setPriceMap({});
        setError("خطا در ارتباط با سرور");
      } finally {
        if (!silent) {
          if (initial) {
            setLoading(false);
          } else {
            setRefreshing(false);
          }
        }
      }
    },
    []
  );

  const requestResync = useCallback(() => {
    const now = Date.now();
    if (now - lastResyncAtRef.current < RESYNC_THROTTLE_MS) return;
    lastResyncAtRef.current = now;
    fetchPrices(false, { silent: true });
  }, [fetchPrices]);

  const trackPriceSeq = useCallback(
    (msg: WsMessage) => {
      const rawSeq = (msg as any).seq;
      const seq = typeof rawSeq === "number" ? rawSeq : Number(rawSeq);
      if (!Number.isFinite(seq) || seq <= 0) return;

      const prevSeq = lastSeqRef.current;
      if (prevSeq !== null && seq > prevSeq + 1) {
        requestResync();
      }
      if (prevSeq === null || seq > prevSeq) {
        lastSeqRef.current = seq;
      }
    },
    [requestResync]
  );

  const applyPriceUpdates = useCallback((updates: UpsertInput[]) => {
    if (!Array.isArray(updates) || updates.length === 0) return;

    setPriceMap((prev) => {
      let changed = false;
      let next = prev;

      updates.forEach((update) => {
        if (!update || !update.productType || typeof update.value !== "number") return;

        const meta = update.meta || {};
        const normalizedTs = normalizeTimestamp(meta.timestamp);
        const rawData = (meta.raw_data ?? meta.rawData ?? meta.raw) as unknown;

        const currentRow = next[update.productType];
        const currentBest = currentRow?.best_price || null;
        const currentBestSource = getBestSource(currentRow);
        const source =
          (typeof meta.source === "string" && meta.source) ||
          currentBest?.source ||
          currentBestSource?.source ||
          (typeof meta.originalSource === "string" && meta.originalSource) ||
          "نامشخص";

        const incomingTradingOpen =
          typeof meta.tradingOpen === "boolean"
            ? meta.tradingOpen
            : typeof meta.trading_open === "boolean"
            ? meta.trading_open
            : undefined;
        const incomingTradingOpenGlobal =
          typeof meta.tradingOpenGlobal === "boolean"
            ? meta.tradingOpenGlobal
            : typeof meta.trading_open_global === "boolean"
            ? meta.trading_open_global
            : undefined;
        const incomingIsAvailable =
          typeof meta.isAvailable === "boolean" ? meta.isAvailable : undefined;

        const nextBestPrice: AdminBestPrice = {
          source,
          value: update.value,
          raw: meta.raw ?? update.value,
          timestamp: new Date(normalizedTs).toISOString(),
          updatedAt: normalizedTs,
          isAvailable: incomingIsAvailable ?? currentBest?.isAvailable,
          tradingOpen: incomingTradingOpen ?? currentBest?.tradingOpen,
          tradingOpenGlobal:
            incomingTradingOpenGlobal ?? currentBest?.tradingOpenGlobal,
        };

        const sameRaw =
          rawData === undefined ||
          serializeRawData(rawData) === serializeRawData(currentBestSource?.raw_data);
        const unchanged =
          Boolean(currentBest) &&
          currentBest?.value === nextBestPrice.value &&
          (currentBest?.source || "") === (nextBestPrice.source || "") &&
          currentBest?.isAvailable === nextBestPrice.isAvailable &&
          currentBest?.tradingOpen === nextBestPrice.tradingOpen &&
          currentBest?.tradingOpenGlobal === nextBestPrice.tradingOpenGlobal &&
          sameRaw;

        if (unchanged) return;

        if (!changed) {
          next = { ...next };
          changed = true;
        }

        let nextSources = Array.isArray(currentRow?.sources)
          ? [...(currentRow?.sources || [])]
          : [];

        if (rawData !== undefined) {
          let targetIndex = nextSources.findIndex((s) => s?.is_best_price);
          if (targetIndex < 0) {
            targetIndex = nextSources.findIndex((s) => s?.source === source);
          }

          const updatedSource = {
            ...(targetIndex >= 0 ? nextSources[targetIndex] : {}),
            source: (targetIndex >= 0 ? nextSources[targetIndex]?.source : null) || source,
            value: update.value,
            is_best_price: true,
            raw_data: rawData as any,
            scraped_at: new Date(normalizedTs).toISOString(),
          };

          if (targetIndex >= 0) {
            nextSources[targetIndex] = updatedSource as any;
            nextSources = nextSources.map((entry, index) =>
              index === targetIndex ? entry : { ...entry, is_best_price: false }
            );
          } else {
            nextSources = [
              updatedSource as any,
              ...nextSources.map((entry) => ({ ...entry, is_best_price: false })),
            ];
          }
        }

        next[update.productType] = {
          ...(currentRow || { product: update.productType }),
          product: update.productType,
          best_price: nextBestPrice,
          sources: rawData !== undefined ? nextSources : currentRow?.sources || [],
        };
      });

      return changed ? next : prev;
    });
  }, []);

  const upsertPrice = useCallback(
    (productType: string, value: number, meta: Record<string, unknown> = {}) => {
      applyPriceUpdates([{ productType, value, meta }]);
    },
    [applyPriceUpdates]
  );

  const handlePriceChanged = useCallback(
    (msg: WsMessage) => {
      trackPriceSeq(msg);
      const data = (msg as any).data || {};
      const productType = data.productType || data.product_type;
      const value = data.price;
      if (!productType || typeof value !== "number") return;
      applyPriceUpdates([{ productType, value, meta: data }]);
    },
    [applyPriceUpdates, trackPriceSeq]
  );

  const handlePriceBatchChanged = useCallback(
    (msg: WsMessage) => {
      trackPriceSeq(msg);
      const data = (msg as any).data || {};
      const products = Array.isArray(data.products) ? data.products : [];
      if (!products.length) return;
      const updates: UpsertInput[] = products
        .map((item: any) => {
          const productType = item.productType || item.product_type;
          if (!productType || typeof item.price !== "number") return null;
          return { productType, value: item.price, meta: item };
        })
        .filter(Boolean) as UpsertInput[];
      applyPriceUpdates(updates);
    },
    [applyPriceUpdates, trackPriceSeq]
  );

  useWsSubscription({ types: "price_changed", handler: handlePriceChanged });
  useWsSubscription({ types: "price_batch_changed", handler: handlePriceBatchChanged });

  const refreshPrices = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const res = await adminApi.refreshPrices();
      if (!res.success) {
        setError(res.message || "رفرش قیمت‌ها ناموفق بود");
      }
      await fetchPrices(false, { silent: true });
    } catch {
      setError("خطا در رفرش قیمت‌ها");
    } finally {
      setRefreshing(false);
    }
  }, [fetchPrices]);

  useEffect(() => {
    if (wsStatus !== "connected") return;
    lastSeqRef.current = null;
    requestResync();
  }, [requestResync, wsStatus]);

  useEffect(() => {
    fetchPrices(true);
  }, [fetchPrices]);

  return {
    prices,
    loading,
    refreshing,
    error,
    fetchPrices,
    refreshPrices,
    upsertPrice,
  };
}
