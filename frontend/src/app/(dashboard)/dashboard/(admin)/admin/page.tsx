/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useMemo } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Loader2,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  Users,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import DataTable, { type TableColumn } from "@/components/shared/DataTable";
import PageHeader from "@/components/shared/PageHeader";
import Pagination from "@/components/shared/Pagination";
import { Button } from "@/components/ui/button";
import { type AdminPriceRow, type AdminUser } from "@/lib/api/endpoints";
import { getProductLabel } from "@/lib/constants/products";
import { useAdminMonitoring } from "@/hooks";
import usePagination from "@/hooks/usePagination";

type MiniOrder = {
  id: number | string;
  order_number: string;
  user_id: number;
  product_type: string;
  total_price: number;
  status: string;
  created_at: string;
};

type MiniExtension = {
  ext_id: string;
  status: string;
  last_seen?: string;
};

const formatCurrency = (value: number | null | undefined) =>
  `${(value ?? 0).toLocaleString("fa-IR")} تومان`;

const tableStyles = {
  tableClassName: "min-w-[960px] w-full border border-gray-200",
  headerRowClassName: "bg-gray-100",
  headerCellClassName:
    "px-4 py-3 text-sm font-semibold text-gray-700 border border-gray-200",
  bodyRowClassName: "hover:bg-gray-50 transition-colors",
  bodyCellClassName:
    "px-4 py-3 text-sm text-gray-900 border border-gray-200 align-top",
};

export default function AdminDashboardPage() {
  const {
    snapshot,
    tradingStatus,
    prices,
    extensions: extensionsRaw,
    recentOrders,
    recentUsers,
    loading,
    refreshing,
    error,
    refresh,
  } = useAdminMonitoring();

  const extensions: MiniExtension[] = useMemo(
    () =>
      (extensionsRaw?.items || []).map((item: any) => ({
        ext_id: item.extId || item.ext_id || item.info?.extId || item.info?.ext_id,
        status: item.health?.status || item.info?.status || "unknown",
        last_seen: item.health?.lastActivity
          ? new Date(item.health.lastActivity).toISOString()
          : undefined,
      })),
    [extensionsRaw]
  );

  const orders: MiniOrder[] = useMemo(
    () =>
      (recentOrders || []).map((order: any) => ({
        id: order.id || order.order_number,
        order_number: order.order_number || order.id,
        user_id: order.user_id,
        product_type: order.product_type,
        total_price: order.total_price,
        status: order.status,
        created_at: order.created_at || order.updated_at || new Date().toISOString(),
      })),
    [recentOrders]
  );

  const users: AdminUser[] = useMemo(
    () => (recentUsers as AdminUser[]) || [],
    [recentUsers]
  );
  const ordersPagination = usePagination(orders, { pageSize: 8 });
  const usersPagination = usePagination(users, { pageSize: 8 });

  const chartData = useMemo(() => {
    const orderStats = snapshot?.orders as Record<string, number> | undefined;
    if (!orderStats) return [];

    return Object.entries(orderStats)
      .filter(([key]) => key !== "total")
      .map(([key, value]) => ({
        name: key,
        value: Number(value) || 0,
      }));
  }, [snapshot]);

  const orderColumns: TableColumn<MiniOrder>[] = useMemo(
    () => [
      {
        key: "order_number",
        header: "سفارش",
        render: (row) => (
          <div className="font-semibold text-gray-900">{row.order_number}</div>
        ),
      },
      {
        key: "user_id",
        header: "کاربر",
        render: (row) => <span className="text-sm text-gray-700">#{row.user_id}</span>,
      },
      {
        key: "product_type",
        header: "محصول",
        render: (row) => (
          <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700">
            {row.product_type}
          </span>
        ),
      },
      {
        key: "total_price",
        header: "مبلغ",
        render: (row) => (
          <span className="font-semibold text-gray-900">
            {formatCurrency(Number(row.total_price) || 0)}
          </span>
        ),
      },
      {
        key: "status",
        header: "وضعیت",
        render: (row) => (
          <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-bold text-gray-800">
            {row.status}
          </span>
        ),
      },
    ],
    []
  );

  const userColumns: TableColumn<AdminUser>[] = useMemo(
    () => [
      { key: "id", header: "ID", render: (row) => `#${row.id}` },
      { key: "username", header: "نام کاربری" },
      {
        key: "role",
        header: "نقش",
        render: (row) => (
          <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700">
            {row.role}
          </span>
        ),
      },
      {
        key: "vip_tier",
        header: "VIP",
        render: (row) => row.vip_tier || "-",
      },
    ],
    []
  );

  const priceHighlights = useMemo(() => {
    const entries = Object.entries(prices);
    return entries.slice(0, 4).map(([product, row]) => ({
      product,
      best: row.best_price?.value ?? null,
      available: row.best_price?.isAvailable ?? row.isAvailable,
      source: row.best_price?.source,
    }));
  }, [prices]);

  const observabilityPanel = useMemo(() => {
    const observability = snapshot?.observability;
    const lastFlush = observability?.lastFlush;
    const alerts = Array.isArray(lastFlush?.alerts) ? lastFlush.alerts : [];
    const counters = lastFlush?.counters || {};
    const histograms = lastFlush?.histograms || {};
    const handleMetric = histograms["ws.price.handle_update_ms"];
    const batchMetric = histograms["ws.price.batch_size"];
    const stageFetchStateMetric = histograms["ws.price.stage.fetch_state_ms"];
    const stageCacheMetric = histograms["ws.price.stage.cache_ms"];
    const stageNotifyQueueMetric = histograms["ws.price.stage.notify_queue_ms"];
    const stageExtensionActivityMetric =
      histograms["ws.price.stage.extension_activity_ms"];
    const stageAlerts = alerts.filter((alert) =>
      String(alert?.key || "").startsWith("ws.price.stage.")
    );
    const flushMs = observability?.flushIntervalMs || 60_000;
    const getPricesCount = counters["http.get_prices.requests"] || 0;
    const getPricesPerMin = Number(((getPricesCount * 60_000) / flushMs).toFixed(1));

    return {
      enabled: observability?.enabled ?? false,
      ts: lastFlush?.ts || null,
      alerts,
      handleAvg: handleMetric?.avg ?? null,
      handleMax: handleMetric?.max ?? null,
      batchMax: batchMetric?.max ?? null,
      stageFetchStateMax: stageFetchStateMetric?.max ?? null,
      stageCacheMax: stageCacheMetric?.max ?? null,
      stageNotifyQueueMax: stageNotifyQueueMetric?.max ?? null,
      stageExtensionActivityMax: stageExtensionActivityMetric?.max ?? null,
      stageAlertsCount: stageAlerts.length,
      getPricesPerMin,
    };
  }, [snapshot]);

  return (
    <div className="min-h-screen bg-[#f5f5f5] px-4 py-6 md:px-8">
      <PageHeader title="داشبورد ادمین" className="mb-4 md:mb-6" />

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-700 shadow-sm">
          <AlertTriangle className="h-5 w-5" />
          <span className="text-sm font-semibold">{error}</span>
        </div>
      )}

      <div className="mb-4 flex justify-end">
        <Button
          variant="outline"
          className="rounded-lg"
          onClick={() => refresh()}
          disabled={refreshing}
        >
          <RefreshCw
            className={`h-4 w-4 ${refreshing ? "animate-spin text-gray-500" : ""}`}
          />
        </Button>
      </div>

      {/* Chart + status */}
      <div className="flex flex-col gap-4">
        <div className="w-full rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-gray-900">وضعیت سفارش‌ها بر اساس وضعیت</h3>
              <p className="text-xs text-gray-500">بر پایه داده‌های مانیتورینگ</p>
            </div>
            {loading && <Loader2 className="h-4 w-4 animate-spin text-gray-500" />}
          </div>
          <div className="mt-3 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData.length ? chartData : [{ name: "بدون داده", value: 0 }]}>
                <defs>
                  <linearGradient id="colorValue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#fbbf24" stopOpacity={0.7} />
                    <stop offset="95%" stopColor="#fbbf24" stopOpacity={0.1} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="value"
                  stroke="#f59e0b"
                  fillOpacity={1}
                  fill="url(#colorValue)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="flex gap-3 w-full">
          <div className="w-full rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gray-900">
                <Activity className="h-5 w-5 text-white" />
              </div>
              <div>
                <p className="text-xs font-semibold text-gray-500">وضعیت بازار</p>
                <p className="text-sm font-bold text-gray-900">
                  {tradingStatus?.isOpen ? "باز" : "بسته"}
                </p>
                <p className="text-xs text-gray-500">
                  آخرین تغییر:{" "}
                  {tradingStatus?.changedAt
                    ? new Intl.DateTimeFormat("fa-IR", {
                        dateStyle: "short",
                        timeStyle: "short",
                      }).format(new Date(tradingStatus.changedAt))
                    : "-"}
                </p>
              </div>
            </div>
          </div>

          <div className="w-full rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-sm font-bold text-gray-900">اکستنشن‌ها</h4>
              <ArrowUpRight className="h-4 w-4 text-gray-500" />
            </div>
            <div className="space-y-2 text-sm">
              {extensions.slice(0, 3).map((ext) => (
                <div
                  key={ext.ext_id}
                  className="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2"
                >
                  <span className="font-semibold text-gray-900">{ext.ext_id}</span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-bold ${
                      ext.status === "active"
                        ? "bg-green-100 text-green-700"
                        : "bg-amber-100 text-amber-700"
                    }`}
                  >
                    {ext.status}
                  </span>
                </div>
              ))}
              {extensions.length === 0 && (
                <div className="text-xs text-gray-500">اطلاعات اکستنشن در دسترس نیست</div>
              )}
            </div>
          </div>

          <div className="w-full rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-sm font-bold text-gray-900">نمونه قیمت‌ها</h4>
              <ArrowUpRight className="h-4 w-4 text-gray-500" />
            </div>
            <div className="space-y-2 text-sm">
              {priceHighlights.map((p) => (
                <div
                  key={p.product}
                  className="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2"
                >
                  <div className="flex flex-col">
                    <span className="font-semibold text-gray-900">
                      {getProductLabel(p.product)}
                    </span>
                    <span className="text-[11px] text-gray-500">
                      {p.source ? `منبع: ${p.source}` : ""}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-gray-600">
                      {formatCurrency(p.best || 0)}
                    </span>
                    {p.available ? (
                      <ShieldCheck className="h-4 w-4 text-green-600" />
                    ) : (
                      <ShieldOff className="h-4 w-4 text-rose-500" />
                    )}
                  </div>
                </div>
              ))}
              {priceHighlights.length === 0 && (
                <div className="text-xs text-gray-500">داده قیمت در دسترس نیست</div>
              )}
            </div>
          </div>

          <div className="w-full rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-sm font-bold text-gray-900">Observability</h4>
              {observabilityPanel.alerts.length > 0 ? (
                <span className="rounded-full bg-rose-100 px-2 py-1 text-xs font-bold text-rose-700">
                  {observabilityPanel.alerts.length} alert
                </span>
              ) : (
                <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-bold text-emerald-700">
                  OK
                </span>
              )}
            </div>
            {!observabilityPanel.enabled ? (
              <div className="text-xs text-gray-500">
                غیرفعال است (OBSERVABILITY_ENABLED=false)
              </div>
            ) : (
              <div className="space-y-2 text-xs text-gray-700">
                <div className="rounded-lg bg-gray-50 px-3 py-2">
                  <div>ws.price.handle_update_ms avg: {observabilityPanel.handleAvg ?? "-"}</div>
                  <div>ws.price.handle_update_ms max: {observabilityPanel.handleMax ?? "-"}</div>
                  <div>ws.price.batch_size max: {observabilityPanel.batchMax ?? "-"}</div>
                  <div>
                    ws.price.stage.fetch_state_ms max:{" "}
                    {observabilityPanel.stageFetchStateMax ?? "-"}
                  </div>
                  <div>
                    ws.price.stage.cache_ms max: {observabilityPanel.stageCacheMax ?? "-"}
                  </div>
                  <div>
                    ws.price.stage.notify_queue_ms max:{" "}
                    {observabilityPanel.stageNotifyQueueMax ?? "-"}
                  </div>
                  <div>
                    ws.price.stage.extension_activity_ms max:{" "}
                    {observabilityPanel.stageExtensionActivityMax ?? "-"}
                  </div>
                  <div>stage alerts: {observabilityPanel.stageAlertsCount}</div>
                  <div>GET /prices per min: {observabilityPanel.getPricesPerMin}</div>
                </div>
                {observabilityPanel.alerts.slice(0, 5).map((alert) => (
                  <div
                    key={`${alert.key}-${alert.message}`}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700"
                  >
                    <div className="font-bold">{alert.key}</div>
                    <div>{alert.message}</div>
                    <div>
                      value={alert.value} threshold={alert.threshold}
                    </div>
                  </div>
                ))}
                {observabilityPanel.ts && (
                  <div className="text-[11px] text-gray-500">
                    آخرین flush:{" "}
                    {new Intl.DateTimeFormat("fa-IR", {
                      dateStyle: "short",
                      timeStyle: "short",
                    }).format(new Date(observabilityPanel.ts))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tables */}
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
            <div>
              <h3 className="text-sm font-bold text-gray-900">آخرین سفارشات</h3>
              <p className="text-xs text-gray-500">GET /api/admin/orders?limit=5</p>
            </div>
            {loading && <Loader2 className="h-4 w-4 animate-spin text-gray-500" />}
          </div>
          <DataTable
            columns={orderColumns}
            data={ordersPagination.pagedData}
            getRowKey={(row) => row.order_number}
            loading={loading}
            loadingText="در حال بارگذاری..."
            tableClassName={tableStyles.tableClassName}
            headerRowClassName={tableStyles.headerRowClassName}
            headerCellClassName={tableStyles.headerCellClassName}
            bodyRowClassName={tableStyles.bodyRowClassName}
            bodyCellClassName={tableStyles.bodyCellClassName}
            emptyText="سفارشی یافت نشد"
          />
          <Pagination
            page={ordersPagination.page}
            totalPages={ordersPagination.totalPages}
            totalItems={ordersPagination.totalItems}
            pageSize={ordersPagination.pageSize}
            onPageChange={ordersPagination.setPage}
            canPrev={ordersPagination.canPrev}
            canNext={ordersPagination.canNext}
          />
        </div>

        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
            <div>
              <h3 className="text-sm font-bold text-gray-900">کاربران اخیر</h3>
              <p className="text-xs text-gray-500">GET /api/admin/users?limit=5</p>
            </div>
            {loading && <Loader2 className="h-4 w-4 animate-spin text-gray-500" />}
          </div>
          <DataTable
            columns={userColumns}
            data={usersPagination.pagedData}
            getRowKey={(row) => row.id}
            loading={loading}
            loadingText="در حال بارگذاری..."
            tableClassName={tableStyles.tableClassName}
            headerRowClassName={tableStyles.headerRowClassName}
            headerCellClassName={tableStyles.headerCellClassName}
            bodyRowClassName={tableStyles.bodyRowClassName}
            bodyCellClassName={tableStyles.bodyCellClassName}
            emptyText="کاربری یافت نشد"
          />
          <Pagination
            page={usersPagination.page}
            totalPages={usersPagination.totalPages}
            totalItems={usersPagination.totalItems}
            pageSize={usersPagination.pageSize}
            onPageChange={usersPagination.setPage}
            canPrev={usersPagination.canPrev}
            canNext={usersPagination.canNext}
          />
        </div>
      </div>
    </div>
  );
}
