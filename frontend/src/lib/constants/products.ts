import type { OrderStatus } from "@/lib/api/types/orders";

export type ProductType =
  | "buy_farda"
  | "buy_full"
  | "buy_half"
  | "buy_now"
  | "buy_oldfull"
  | "buy_oldhalf"
  | "buy_oldquarter"
  | "buy_pasfarda"
  | "buy_quarter"
  | "sell_farda"
  | "sell_full"
  | "sell_half"
  | "sell_now"
  | "sell_oldfull"
  | "sell_oldhalf"
  | "sell_oldquarter"
  | "sell_pasfarda"
  | "sell_quarter";

export const PRODUCT_TYPES: ProductType[] = [
  "buy_farda",
  "buy_full",
  "buy_half",
  "buy_now",
  "buy_oldfull",
  "buy_oldhalf",
  "buy_oldquarter",
  "buy_pasfarda",
  "buy_quarter",
  "sell_farda",
  "sell_full",
  "sell_half",
  "sell_now",
  "sell_oldfull",
  "sell_oldhalf",
  "sell_oldquarter",
  "sell_pasfarda",
  "sell_quarter",
];

export const PRODUCT_NAME_MAP: Record<ProductType, string> = {
  buy_farda: "خرید فردا",
  buy_full: "خرید سکه تمام",
  buy_half: "خرید نیم سکه",
  buy_now: "خرید فوری",
  buy_oldfull: "خرید سکه تمام قدیمی",
  buy_oldhalf: "خرید نیم سکه قدیمی",
  buy_oldquarter: "خرید ربع سکه قدیمی",
  buy_pasfarda: "خرید پس فردا",
  buy_quarter: "خرید ربع سکه",
  sell_farda: "فروش فردا",
  sell_full: "فروش سکه تمام",
  sell_half: "فروش نیم سکه",
  sell_now: "فروش فوری",
  sell_oldfull: "فروش سکه تمام قدیمی",
  sell_oldhalf: "فروش نیم سکه قدیمی",
  sell_oldquarter: "فروش ربع سکه قدیمی",
  sell_pasfarda: "فروش پس فردا",
  sell_quarter: "فروش ربع سکه",
};

export const getProductLabel = (productType: string) =>
  PRODUCT_NAME_MAP[productType as ProductType] ?? productType;

export type TransactionStatus = OrderStatus | "expired";

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "در انتظار",
  processing: "در حال پردازش",
  completed: "موفق",
  failed: "ناموفق",
  cancelled: "لغو شده",
};

export const ORDER_STATUS_BADGE_CLASSES: Record<OrderStatus, string> = {
  pending: "bg-amber-50 text-amber-800 border border-amber-200",
  processing: "bg-amber-100 text-amber-800",
  completed: "bg-emerald-100 text-emerald-800",
  failed: "bg-rose-100 text-rose-800",
  cancelled: "bg-gray-100 text-gray-700",
};

export const TRANSACTION_STATUS_LABELS: Record<TransactionStatus, string> = {
  ...ORDER_STATUS_LABELS,
  expired: "منقضی شده",
};

export const TRANSACTION_STATUS_BADGE_CLASSES: Record<TransactionStatus, string> = {
  pending: "bg-slate-100 text-slate-700",
  processing: "bg-amber-100 text-amber-800",
  completed: "bg-emerald-100 text-emerald-800",
  failed: "bg-rose-100 text-rose-800",
  cancelled: "bg-gray-100 text-gray-700",
  expired: "bg-gray-100 text-gray-700",
};

export const TRANSACTION_STATUS_FILTERS: Array<{
  value: TransactionStatus | "all";
  label: string;
}> = [
  { value: "all", label: "همه وضعیت‌ها" },
  { value: "completed", label: TRANSACTION_STATUS_LABELS.completed },
  { value: "processing", label: TRANSACTION_STATUS_LABELS.processing },
  { value: "pending", label: TRANSACTION_STATUS_LABELS.pending },
  { value: "failed", label: TRANSACTION_STATUS_LABELS.failed },
  { value: "cancelled", label: TRANSACTION_STATUS_LABELS.cancelled },
  { value: "expired", label: TRANSACTION_STATUS_LABELS.expired },
];
