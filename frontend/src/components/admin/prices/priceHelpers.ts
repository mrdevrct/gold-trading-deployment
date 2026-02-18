/* eslint-disable @typescript-eslint/no-explicit-any */

import type { AdminPriceWithProduct } from "@/hooks/useAdminPrices";

const sourceLabelMap: Record<string, string> = {
  site1: "سایت ۱",
  site2: "سایت ۲",
  site3: "سایت ۳",
  site4: "سایت ۴",
  site5: "سایت ۵",
  site6: "سایت ۶",
};

export const getSourceLabel = (source?: string) =>
  source ? sourceLabelMap[source] || source : "-";

export const formatNumber = (value: unknown) => {
  const num = typeof value === "string" ? Number(value) : (value as number | null | undefined);
  if (!num && num !== 0) return "-";
  return num.toLocaleString("fa-IR");
};

export const formatTimestamp = (value?: string | number) => {
  if (!value) return "-";
  const date = typeof value === "number" ? new Date(value) : new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("fa-IR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
};

export const normalizePriceValue = (value: unknown): number | null => {
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const cleaned = value.replace(/,/g, "");
    const parsed = Number(cleaned);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
};

export const extractSitePrices = (row: AdminPriceWithProduct) => {
  const rawPayload = row.sources?.find((s) => s.raw_data)?.raw_data;
  if (!rawPayload) {
    return (
      row.sources?.map((s) => ({
        source: s.source,
        price: normalizePriceValue((s as any).price ?? s.value),
      })) || []
    );
  }

  let parsed: any = rawPayload;
  if (typeof rawPayload === "string") {
    try {
      parsed = JSON.parse(rawPayload);
    } catch {
      return [];
    }
  }

  if (!parsed || typeof parsed !== "object") return [];

  return Object.entries(parsed).map(([source, price]) => ({
    source,
    price: normalizePriceValue(price),
  }));
};
