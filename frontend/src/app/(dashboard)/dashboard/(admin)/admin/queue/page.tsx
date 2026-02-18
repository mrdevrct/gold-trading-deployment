"use client";

import { useMemo } from "react";
import { AlertTriangle, Loader2, RefreshCw, Server, Zap } from "lucide-react";

import DataTable, { type TableColumn } from "@/components/shared/DataTable";
import PageHeader from "@/components/shared/PageHeader";
import Pagination from "@/components/shared/Pagination";
import { Button } from "@/components/ui/button";
import { useAdminQueue } from "@/hooks";
import usePagination from "@/hooks/usePagination";
import type { AdminQueueRow } from "@/hooks/useAdminQueue";

const formatTime = (ts: number) =>
  new Intl.DateTimeFormat("fa-IR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(ts));

const formatPrice = (value: number) =>
  `${value.toLocaleString("fa-IR")} تومان`;

export default function AdminQueuePage() {
  const {
    status,
    rows,
    loading,
    refreshing,
    clearing,
    error,
    refresh,
    clearQueue,
  } = useAdminQueue();

  const stats = status || {
    isProcessing: false,
    queueLength: 0,
    activeExtensions: 0,
  };
  const isBusy = loading || refreshing;
  const pager = usePagination(rows, { pageSize: 20 });

  const columns: TableColumn<AdminQueueRow>[] = useMemo(
    () => [
      {
        key: "order_id",
        header: "سفارش",
        render: (row) => (
          <div className="font-semibold text-gray-900">{row.order_id}</div>
        ),
      },
      {
        key: "state",
        header: "وضعیت",
        align: "center",
        render: (row) =>
          row.state === "processing" ? (
            <div className="flex flex-col items-center gap-1">
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                در حال پردازش
              </span>
              {row.extensionId && (
                <span className="text-[11px] font-semibold text-gray-500">
                  {row.extensionId}
                </span>
              )}
            </div>
          ) : (
            <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700">
              در صف
            </span>
          ),
      },
      {
        key: "product_type",
        header: "محصول",
        render: (row) => (
          <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700">
            {row.product_type}
          </span>
        ),
      },
      {
        key: "amount",
        header: "مقدار",
        align: "center",
        render: (row) => (
          <span className="font-semibold text-gray-900">
            {row.amount.toLocaleString("fa-IR")}
          </span>
        ),
      },
      {
        key: "total_price",
        header: "مبلغ کل",
        render: (row) => (
          <span className="font-semibold text-green-700">
            {formatPrice(row.total_price)}
          </span>
        ),
      },
      {
        key: "website",
        header: "سایت",
        render: (row) => row.website || "-",
      },
      {
        key: "timestamp",
        header: "زمان",
        render: (row) => (
          <div className="text-sm text-gray-700">
            {formatTime(row.timestamp)}
          </div>
        ),
      },
    ],
    []
  );

  return (
    <div className="p-3 md:p-6 bg-bg min-h-screen">
      <PageHeader title="صف پردازش سفارشات" className="mb-4 md:mb-6" />

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-700 shadow-sm">
          <AlertTriangle className="h-5 w-5" />
          <span className="text-sm font-semibold">{error}</span>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-gray-500">وضعیت پردازش</p>
              <p className="text-lg font-bold text-gray-900">
                {stats.isProcessing ? "فعال" : "متوقف"}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gray-900 text-white">
              <Zap className="h-5 w-5" />
            </div>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            وضعیت از GET /api/admin/queue/status خوانده می‌شود و با نوتیفیکیشن وب‌سوکت تازه می‌شود.
          </p>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-gray-500">تعداد در صف</p>
              <p className="text-lg font-bold text-gray-900">
                {loading ? "..." : stats.queueLength.toLocaleString("fa-IR")}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <Server className="h-5 w-5" />
            </div>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            پاکسازی با POST /api/admin/queue/clear قابل انجام است.
          </p>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-gray-500">اکستنشن فعال</p>
                <p className="text-lg font-bold text-gray-900">
                  {loading
                    ? "..."
                    : stats.activeExtensions.toLocaleString("fa-IR")}
                </p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-green-100 text-green-700">
                <RefreshCw className="h-5 w-5" />
              </div>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            تعداد اتصال فعال extension‌ها برای پردازش سفارش‌ها.
          </p>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-end gap-2">
        <Button
          variant="outline"
          className="rounded-lg"
          onClick={refresh}
          disabled={isBusy}
        >
          <RefreshCw
            className={`h-4 w-4 ${
              isBusy ? "animate-spin text-gray-500" : ""
            }`}
          />
        </Button>
        <Button
          className="rounded-lg"
          variant="secondary"
          disabled={clearing}
          onClick={clearQueue}
        >
          {clearing ? (
            <span className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              در حال پاکسازی
            </span>
          ) : (
            "پاکسازی صف"
          )}
        </Button>
      </div>

      <div className="mt-6 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
          <div>
            <h3 className="text-sm font-bold text-gray-900">سفارشات اخیر</h3>
            <p className="text-xs text-gray-500">
              ترکیب سفارش‌های «در حال پردازش» و «در صف»؛ با وب‌سوکت به‌روز می‌شود.
            </p>
          </div>
          <div className="text-xs text-gray-500">
            {pager.totalItems.toLocaleString("fa-IR")} مورد
          </div>
        </div>

        <DataTable
          columns={columns}
          data={pager.pagedData}
          getRowKey={(row) => `${row.state}-${row.order_id}-${row.timestamp}`}
          loading={isBusy}
          tableClassName="w-full border-separate border-spacing-0"
          headerRowClassName="bg-gray-50/80"
          headerCellClassName="px-4 py-3 text-xs font-semibold text-gray-600 border-b border-gray-200"
          bodyRowClassName="hover:bg-amber-50/40 transition-colors border-b border-gray-100 last:border-0"
          bodyCellClassName="px-4 py-3 text-sm text-gray-900 align-top"
          emptyText="سفارشی یافت نشد"
        />

        <Pagination
          page={pager.page}
          totalPages={pager.totalPages}
          totalItems={pager.totalItems}
          pageSize={pager.pageSize}
          onPageChange={pager.setPage}
          canNext={!isBusy && pager.canNext}
          canPrev={!isBusy && pager.canPrev}
        />
      </div>
    </div>
  );
}
