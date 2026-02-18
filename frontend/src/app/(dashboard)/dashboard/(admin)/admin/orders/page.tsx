/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useMemo } from "react";
import DataTable, { type TableColumn } from "@/components/shared/DataTable";
import PageHeader from "@/components/shared/PageHeader";
import {
  getProductLabel,
  ORDER_STATUS_BADGE_CLASSES,
  ORDER_STATUS_LABELS,
} from "@/lib/constants/products";
import type { Order } from "@/lib/api/types/orders";
import { useAdminOrders } from "@/hooks";

type OrderRowStatus = "pending" | "processing" | "completed" | "failed" | "cancelled";

type AdminOrderRow = {
  id: string;
  user: string;
  product: string;
  side: "خرید" | "فروش";
  amount: number;
  price: number;
  status: OrderRowStatus;
  message: string;
  createdAt: string;
};

const normalizeOrders = (items: Order[]): AdminOrderRow[] =>
  items.map((order) => {
    const side: "خرید" | "فروش" = order.product_type.startsWith("buy") ? "خرید" : "فروش";
    const userLabel =
      (order as any).user?.full_name ||
      (order as any).user?.username ||
      (order as any).user?.phone ||
      `کاربر #${order.user_id}`;

    return {
      id: order.order_number || String(order.id),
      user: userLabel,
      product: getProductLabel(order.product_type),
      side,
      amount: Number(order.amount) || 0,
      price: Number(order.total_price) || 0,
      status: (order.status as OrderRowStatus) || "pending",
      message: order.message || "—",
      createdAt: order.created_at || order.updated_at || new Date().toISOString(),
    };
  });

export default function Page() {
  const { orders: fetchedOrders, loading, error, refresh } = useAdminOrders({
    limit: 200,
  });

  const orders = useMemo(
    () => normalizeOrders(fetchedOrders as unknown as Order[]),
    [fetchedOrders]
  );

  const columns: TableColumn<AdminOrderRow>[] = useMemo(
    () => [
      { key: "id", header: "شناسه", align: "right" },
      { key: "user", header: "کاربر", align: "right" },
      { key: "product", header: "محصول", align: "right" },
      {
        key: "side",
        header: "نوع سفارش",
        align: "center",
        render: (row) => (
          <span
            className={`px-3 py-1 rounded-full text-xs font-bold ${
              row.side === "خرید"
                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                : "bg-blue-50 text-blue-700 border border-blue-200"
            }`}
          >
            {row.side}
          </span>
        ),
      },
      {
        key: "amount",
        header: "تعداد",
        align: "center",
        render: (row) => row.amount.toLocaleString("fa-IR"),
      },
      {
        key: "price",
        header: "قیمت کل (تومان)",
        align: "center",
        render: (row) => row.price.toLocaleString("fa-IR"),
      },
      {
        key: "status",
        header: "وضعیت",
        align: "center",
          render: (row) => (
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold ${
                ORDER_STATUS_BADGE_CLASSES[row.status]
              }`}
            >
              {ORDER_STATUS_LABELS[row.status]}
            </span>
          ),
        },
      {
        key: "message",
        header: "پیام",
        align: "right",
        render: (row) => row.message || "—",
      },
      {
        key: "createdAt",
        header: "تاریخ ثبت",
        align: "right",
        render: (row) =>
          new Intl.DateTimeFormat("fa-IR", {
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          }).format(new Date(row.createdAt)),
      },
    ],
    []
  );

  return (
    <div>
      <PageHeader title="مدیریت سفارش‌ها" className="mb-4 md:mb-6" />

      <div className="mb-4 flex justify-end">
        <button
          onClick={() => refresh({ limit: 200 })}
          className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          disabled={loading}
        >
          <span>بروزرسانی</span>
          {loading && <span className="h-3 w-3 animate-spin rounded-full border border-gray-400 border-t-transparent" />}
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-700">
          {error}
        </div>
      )}

      <div className="rounded-xl bg-white shadow-sm overflow-hidden">
        <DataTable
          columns={columns}
          data={orders}
          getRowKey={(row) => row.id}
          loading={loading}
          loadingText="در حال دریافت سفارش‌ها..."
          tableClassName="min-w-[1000px] w-full border border-gray-200"
          headerRowClassName="bg-gray-100"
          headerCellClassName="px-4 py-3 text-sm font-bold text-gray-900 border border-gray-200"
          bodyRowClassName="hover:bg-gray-50 transition-colors"
          bodyCellClassName="px-4 py-3 text-sm text-gray-800 border border-gray-200 whitespace-nowrap"
          emptyText={error ? "—" : "سفارشی ثبت نشده است."}
        />
      </div>
    </div>
  );
}
