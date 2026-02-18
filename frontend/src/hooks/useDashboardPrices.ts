/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import useWsSubscription from "@/hooks/useWsSubscription";
import type { WsMessage } from "@/lib/websocket/types";
import type { PriceItem, PriceResponse, PriceQuote } from "@/data/prices";
import { useWsStore } from "@/store/wsStore";
import { useAuthStore } from "@/store";
import { pricesApi } from "@/lib/api/endpoints";
import { config } from "@/lib/config";

const toTitleCase = (value: string) =>
  value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());

const createFallbackItem = (key: string): PriceItem => ({
  key,
  title_fa: key,
  title_en: toTitleCase(key),
  unit: "IRR",
  precision: 0,
  icon: "gold",
  buy: {},
  sell: {},
});

const parseProductType = (productType: string) => {
  if (productType.startsWith("buy_")) {
    return { key: productType.slice(4), side: "buy" as const };
  }
  if (productType.startsWith("sell_")) {
    return { key: productType.slice(5), side: "sell" as const };
  }
  return null;
};

const RESYNC_THROTTLE_MS = 3000;

const isQuoteUnchanged = (
  current: PriceQuote,
  next: {
    value: number;
    finalPrice: number | null;
    isAvailable: boolean | undefined;
    tradingOpen: boolean | undefined;
  }
) =>
  current.value === next.value &&
  (current.finalPrice ?? null) === next.finalPrice &&
  current.isAvailable === next.isAvailable &&
  current.tradingOpen === next.tradingOpen;

export function useDashboardPrices() {
  const [priceMap, setPriceMap] = useState<Record<string, PriceItem>>({});
  const [orderedKeys, setOrderedKeys] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [globalTradingOpen, setGlobalTradingOpen] = useState(true);
  const wsStatus = useWsStore((state) => state.status);
  const userId = useAuthStore((state) => state.user?.id);
  const lastSeqRef = useRef<number | null>(null);
  const lastResyncAtRef = useRef(0);

  const fetchPrices = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = Boolean(opts?.silent);
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await pricesApi.getAll();
      if (res.success && res.data) {
        const next = Array.isArray(res.data) ? res.data : [];
        const nextMap = next.reduce<Record<string, PriceItem>>((acc, item) => {
          acc[item.key] = item;
          return acc;
        }, {});
        setPriceMap(nextMap);
        setOrderedKeys(next.map((item) => item.key));
      } else {
        setError(res.message || "خطا در دریافت قیمت‌ها");
      }
    } catch {
      setError("خطا در دریافت قیمت‌ها");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const prices = useMemo<PriceResponse>(
    () =>
      orderedKeys
        .map((key) => priceMap[key])
        .filter((item): item is PriceItem => Boolean(item)),
    [orderedKeys, priceMap]
  );

  const requestResync = useCallback(() => {
    const now = Date.now();
    if (now - lastResyncAtRef.current < RESYNC_THROTTLE_MS) return;
    lastResyncAtRef.current = now;
    fetchPrices({ silent: true });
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

  useEffect(() => {
    fetchPrices();
  }, [fetchPrices]);

  useEffect(() => {
    // If WS isn't connected, poll prices as a fallback to avoid stale UI.
    if (wsStatus === "connected") return;
    const intervalMs = config.prices.refreshInterval || 10_000;
    const id = setInterval(() => {
      fetchPrices({ silent: true });
    }, intervalMs);
    return () => clearInterval(id);
  }, [wsStatus, fetchPrices]);

  useEffect(() => {
    if (wsStatus !== "connected") return;
    // Reconnect = potential sequence jump; reset and refresh snapshot once.
    lastSeqRef.current = null;
    requestResync();
  }, [wsStatus, requestResync]);

  const handlePriceChanged = useCallback((msg: WsMessage) => {
    trackPriceSeq(msg);
    const data = (msg as any).data || {};
    const productType = data.productType || data.product_type;
    const value = data.price;
    const ts = data.timestamp || Date.now();
    if (!productType || typeof value !== "number") return;
    const parsed = parseProductType(productType);
    if (!parsed) return;

    const incomingAvailability =
      typeof data.isAvailable === "boolean" ? data.isAvailable : undefined;
    const incomingTradingOpen = data.tradingOpen ?? data.trading_open ?? undefined;
    const incomingGlobalTradingOpen =
      data.tradingOpenGlobal ?? data.trading_open_global ?? undefined;

    if (incomingGlobalTradingOpen !== undefined) {
      setGlobalTradingOpen(Boolean(incomingGlobalTradingOpen));
    }

    const incomingFinalPrice =
      typeof data.finalPrice === "number"
        ? data.finalPrice
        : typeof data.final_price === "number"
        ? data.final_price
        : undefined;

    setPriceMap((prev) => {
      const baseItem = prev[parsed.key] || createFallbackItem(parsed.key);
      const current = (baseItem[parsed.side] || {}) as PriceQuote;

      const userFee =
        typeof current.userFee === "string"
          ? parseFloat(current.userFee)
          : current.userFee ?? 0;
      const vipDiscount =
        typeof current.vipDiscount === "string"
          ? parseFloat(current.vipDiscount)
          : current.vipDiscount ?? 0;
      // userFee is the total fee (not added to systemFee)
      const computedFinal =
        typeof value === "number"
          ? value + value * (userFee - vipDiscount)
          : current.finalPrice ?? null;

      const updated = {
        ...current,
        source: current.source || "ws",
        value,
        raw: value,
        basePrice: value,
        timestamp: new Date(ts).toISOString(),
        updatedAt: ts,
        finalPrice: incomingFinalPrice ?? computedFinal,
        isAvailable:
          incomingAvailability !== undefined ? incomingAvailability : current.isAvailable,
        tradingOpen:
          incomingTradingOpen !== undefined
            ? Boolean(incomingTradingOpen)
            : current.tradingOpen,
      };

      if (
        isQuoteUnchanged(current, {
          value,
          finalPrice: updated.finalPrice ?? null,
          isAvailable: updated.isAvailable,
          tradingOpen: updated.tradingOpen,
        })
      ) {
        return prev;
      }

      const merged = {
        ...baseItem,
        [parsed.side]: updated,
      };

      if (!prev[parsed.key]) {
        setOrderedKeys((prevKeys) =>
          prevKeys.includes(parsed.key) ? prevKeys : [...prevKeys, parsed.key]
        );
      }

      return {
        ...prev,
        [parsed.key]: merged,
      };
    });
  }, [trackPriceSeq]);

  const handlePriceBatchChanged = useCallback((msg: WsMessage) => {
    trackPriceSeq(msg);
    const data = (msg as any).data || {};
    const products = Array.isArray(data.products) ? data.products : [];
    const incomingGlobalTradingOpen =
      data.tradingOpenGlobal ?? data.trading_open_global ?? undefined;
    if (incomingGlobalTradingOpen !== undefined) {
      setGlobalTradingOpen(Boolean(incomingGlobalTradingOpen));
    }

    if (!products.length) return;

    setPriceMap((prev) => {
      let changed = false;
      let next = prev;
      const newKeys: string[] = [];

      products.forEach((item: any) => {
        const productType = item.productType || item.product_type;
        if (!productType || typeof item.price !== "number") return;
        const parsed = parseProductType(productType);
        if (!parsed) return;

        const ts = item.timestamp || Date.now();
        const incomingFinalPrice =
          typeof item.finalPrice === "number"
            ? item.finalPrice
            : typeof item.final_price === "number"
            ? item.final_price
            : undefined;

        const baseItem = next[parsed.key] || createFallbackItem(parsed.key);
        const current = (baseItem[parsed.side] || {}) as PriceQuote;

        const userFee =
          typeof current.userFee === "string"
            ? parseFloat(current.userFee)
            : current.userFee ?? 0;
        const vipDiscount =
          typeof current.vipDiscount === "string"
            ? parseFloat(current.vipDiscount)
            : current.vipDiscount ?? 0;
        // userFee is the total fee (not added to systemFee)
        const computedFinal =
          typeof item.price === "number"
            ? item.price + item.price * (userFee - vipDiscount)
            : current.finalPrice ?? null;

        const updated = {
          ...current,
          source: current.source || "ws",
          value: item.price,
          raw: item.price,
          basePrice: item.price,
          timestamp: new Date(ts).toISOString(),
          updatedAt: ts,
          finalPrice: incomingFinalPrice ?? computedFinal,
          isAvailable:
            typeof item.isAvailable === "boolean" ? item.isAvailable : current.isAvailable,
          tradingOpen:
            item.tradingOpen !== undefined
              ? Boolean(item.tradingOpen)
              : item.trading_open !== undefined
              ? Boolean(item.trading_open)
              : current.tradingOpen,
        };

        if (
          isQuoteUnchanged(current, {
            value: item.price,
            finalPrice: updated.finalPrice ?? null,
            isAvailable: updated.isAvailable,
            tradingOpen: updated.tradingOpen,
          })
        ) {
          return;
        }

        const merged = {
          ...baseItem,
          [parsed.side]: updated,
        };

        if (!changed) {
          next = { ...next };
          changed = true;
        }
        next[parsed.key] = merged;
        if (!prev[parsed.key]) {
          newKeys.push(parsed.key);
        }
      });

      if (newKeys.length > 0) {
        setOrderedKeys((prevKeys) => {
          const mergedKeys = [...prevKeys];
          newKeys.forEach((key) => {
            if (!mergedKeys.includes(key)) {
              mergedKeys.push(key);
            }
          });
          return mergedKeys;
        });
      }

      return changed ? next : prev;
    });
  }, [trackPriceSeq]);

  const handleGlobalStatus = useCallback((msg: WsMessage) => {
    const data = (msg as any).data || {};
    const open = data.tradingOpen ?? data.trading_open ?? data.isOpen ?? data.is_open;
    if (open === undefined) return;
    const isOpen = Boolean(open);
    setGlobalTradingOpen(isOpen);
  }, []);

  const handleProductStatus = useCallback((msg: WsMessage) => {
    const data = (msg as any).data || {};
    const productType = data.productType || data.product_type;
    if (
      !productType ||
      (typeof data.tradingOpen === "undefined" &&
        typeof data.trading_open === "undefined")
    ) {
      return;
    }
    const isOpen = data.tradingOpen ?? data.trading_open;
    const parsed = parseProductType(productType);
    if (!parsed) return;
    setPriceMap((prev) => {
      const baseItem = prev[parsed.key] || createFallbackItem(parsed.key);
      const current = (baseItem[parsed.side] || {}) as PriceQuote;
      const nextTradingOpen = Boolean(isOpen);
      if (current.tradingOpen === nextTradingOpen) {
        return prev;
      }
      const merged = {
        ...baseItem,
        [parsed.side]: {
          ...current,
          tradingOpen: nextTradingOpen,
        },
      };

      if (!prev[parsed.key]) {
        setOrderedKeys((prevKeys) =>
          prevKeys.includes(parsed.key) ? prevKeys : [...prevKeys, parsed.key]
        );
      }

      return {
        ...prev,
        [parsed.key]: merged,
      };
    });
  }, []);

  useWsSubscription({ types: "price_changed", handler: handlePriceChanged });
  useWsSubscription({ types: "price_batch_changed", handler: handlePriceBatchChanged });
  useWsSubscription({
    types: ["global_trading_status_changed", "trading_status_changed"],
    handler: handleGlobalStatus,
  });
  useWsSubscription({
    types: "product_trading_status_changed",
    handler: handleProductStatus,
  });

  // When user fees/discounts change, refresh prices so finalPrice updates immediately.
  useWsSubscription({
    types: ["user_fee_updated", "user_updated"],
    handler: useCallback(
      (msg: WsMessage) => {
        if (wsStatus !== "connected") return;

        const data = (msg as unknown as { data?: Record<string, unknown> }).data || {};
        const msgUserId = (data.userId as number) || (data.id as number) || null;

        if (msg.type === "user_updated") {
          if (!userId || !msgUserId || msgUserId !== userId) return;
          const hasFeeChange =
            "user_fee" in data || "vip_discount" in data || "vipDiscount" in data;
          if (!hasFeeChange) return;
        }

        // user_fee_updated is sent only to the target user; refresh silently.
        fetchPrices({ silent: true });
      },
      [fetchPrices, userId, wsStatus]
    ),
  });

  return {
    prices,
    loading,
    error,
    wsStatus,
    globalTradingOpen,
    fetchPrices: () => fetchPrices(),
  };
}

export default useDashboardPrices;
