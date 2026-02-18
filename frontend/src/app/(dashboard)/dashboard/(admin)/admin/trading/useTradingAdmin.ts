"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import adminApi, {
  type TradingFlag,
  type TradingStatus,
} from "@/lib/api/admin";

const fallbackStatus: TradingStatus = {
  isOpen: true,
  changedAt: new Date().toISOString(),
  nextOpenAt: null,
};

const fallbackFlags: TradingFlag[] = [
  { product_type: "buy_full", is_enabled: true, reason: null },
  {
    product_type: "sell_full",
    is_enabled: true,
    reason: null,
  },
  {
    product_type: "buy_half",
    is_enabled: false,
    reason: "منتظر به‌روزرسانی قیمت",
    updated_at: new Date().toISOString(),
  },
];

export const formatDateTime = (value?: string | null) => {
  if (!value) return "ثبت نشده";
  try {
    return new Intl.DateTimeFormat("fa-IR", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));
  } catch (error) {
    return "ثبت نشده";
  }
};

const isoToLocalInput = (value: string | null) => {
  if (!value) return "";
  const date = new Date(value);
  const offsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
};

const buildReasonDrafts = (flags: TradingFlag[]) =>
  flags.reduce<Record<string, string>>((acc, flag) => {
    acc[flag.product_type] = flag.reason ?? "";
    return acc;
  }, {});

const useTradingAdmin = () => {
  const [status, setStatus] = useState<TradingStatus>(fallbackStatus);
  const [flags, setFlags] = useState<TradingFlag[]>([]);
  const [reasonDrafts, setReasonDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingStatus, setSavingStatus] = useState(false);
  const [flagSaving, setFlagSaving] = useState<Record<string, boolean>>({});
  const [nextOpenAtInput, setNextOpenAtInput] = useState(
    isoToLocalInput(fallbackStatus.nextOpenAt)
  );
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const fetchData = useCallback(async (showFullLoading = false) => {
    setFeedback(null);
    if (showFullLoading) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }

    try {
      const [statusRes, flagsRes] = await Promise.all([
        adminApi.getTradingStatus(),
        adminApi.getTradingFlags(),
      ]);

      if (statusRes.success && statusRes.data) {
        setStatus(statusRes.data);
        setNextOpenAtInput(isoToLocalInput(statusRes.data.nextOpenAt));
      } else {
        setStatus(fallbackStatus);
      }

      if (flagsRes.success && flagsRes.data) {
        setFlags(flagsRes.data);
        setReasonDrafts(buildReasonDrafts(flagsRes.data));
      } else {
        setFlags(fallbackFlags);
        setReasonDrafts(buildReasonDrafts(fallbackFlags));
      }
    } catch (error) {
      setFeedback({
        type: "error",
        text: "خطا در دریافت وضعیت معاملات. داده آزمایشی نمایش داده شد.",
      });
      setStatus(fallbackStatus);
      let appliedFallback = false;
      setFlags((prev) => {
        if (prev.length === 0) {
          appliedFallback = true;
          return fallbackFlags;
        }
        return prev;
      });
      if (appliedFallback) {
        setReasonDrafts(buildReasonDrafts(fallbackFlags));
      }
    } finally {
      if (showFullLoading) {
        setLoading(false);
      } else {
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchData(true);
  }, [fetchData]);

  const enabledCount = useMemo(
    () => flags.filter((flag) => flag.is_enabled).length,
    [flags]
  );

  const handleStatusChange = useCallback(
    async (isOpen: boolean) => {
      setSavingStatus(true);
      setFeedback(null);
      const nextOpenAtValue =
        isOpen || !nextOpenAtInput
          ? null
          : new Date(nextOpenAtInput).toISOString();

      try {
        const res = await adminApi.updateTradingStatus({
          isOpen,
          nextOpenAt: nextOpenAtValue,
        });

        if (res.success && res.data) {
          setStatus(res.data);
          setNextOpenAtInput(isoToLocalInput(res.data.nextOpenAt));
          setFeedback({
            type: "success",
            text:
              res.message ||
              (isOpen ? "معاملات باز شد" : "معاملات به صورت سراسری بسته شد"),
          });
        } else {
          setFeedback({
            type: "error",
            text: res.message || "خطا در به‌روزرسانی وضعیت معاملات",
          });
        }
      } catch (error) {
        setFeedback({
          type: "error",
          text: "خطا در برقراری ارتباط با سرور",
        });
      } finally {
        setSavingStatus(false);
      }
    },
    [nextOpenAtInput]
  );

  const handleFlagUpdate = useCallback(
    async (productType: string, targetEnabled?: boolean) => {
      const desiredState =
        targetEnabled ??
        flags.find((flag) => flag.product_type === productType)?.is_enabled ??
        true;
      const reason = (reasonDrafts[productType] ?? "").trim() || null;

      setFlagSaving((prev) => ({ ...prev, [productType]: true }));
      setFeedback(null);

      try {
        const res = await adminApi.updateTradingFlag(productType, {
          is_enabled: desiredState,
          reason,
        });

        if (res.success && res.data) {
          const updatedFlag = res.data;
          setFlags((prev) =>
            prev.map((flag) =>
              flag.product_type === productType
                ? { ...flag, ...updatedFlag }
                : flag
            )
          );
          setReasonDrafts((prev) => ({
            ...prev,
            [productType]: updatedFlag.reason ?? "",
          }));
          setFeedback({
            type: "success",
            text:
              res.message ||
              (desiredState ? "محصول فعال شد" : "محصول غیرفعال شد"),
          });
        } else {
          setFeedback({
            type: "error",
            text: res.message || "خطا در به‌روزرسانی وضعیت محصول",
          });
        }
      } catch (error) {
        setFeedback({
          type: "error",
          text: "خطا در برقراری ارتباط با سرور",
        });
      } finally {
        setFlagSaving((prev) => ({ ...prev, [productType]: false }));
      }
    },
    [flags, reasonDrafts]
  );

  return {
    status,
    flags,
    reasonDrafts,
    setReasonDrafts,
    loading,
    refreshing,
    savingStatus,
    flagSaving,
    nextOpenAtInput,
    setNextOpenAtInput,
    feedback,
    setFeedback,
    fetchData,
    handleStatusChange,
    handleFlagUpdate,
    enabledCount,
  };
};

export default useTradingAdmin;
