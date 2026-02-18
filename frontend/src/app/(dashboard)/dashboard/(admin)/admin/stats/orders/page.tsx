"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";

import PageHeader from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import adminApi from "@/lib/api/admin";
import type { ApiResponse } from "@/types";

type OrderStats = {
  total_orders: number;
  status_breakdown?: Record<string, number>;
  total_volume: number;
  average_order: number;
};

const formatNumber = (val: number) => val.toLocaleString("fa-IR");

export default function AdminOrderStatsPage() {
  const [stats, setStats] = useState<OrderStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchStats();
  }, []);

  const fetchStats = async () => {
    setLoading(true);
    setError(null);
    try {
      // GET /api/admin/stats/orders
      const res = (await adminApi.getOrderStats()) as ApiResponse<OrderStats>;
      if (res.success && res.data) {
        setStats(res.data);
      } else {
        setStats(null);
        setError(res.message || "داده واقعی دریافت نشد");
      }
    } catch (err) {
      setStats(null);
      setError("خطا در ارتباط با سرور");
    } finally {
      setLoading(false);
    }
  };

  const data: OrderStats = {
    total_orders: stats?.total_orders || 0,
    status_breakdown: stats?.status_breakdown || {},
    total_volume: stats?.total_volume || 0,
    average_order: stats?.average_order || 0,
  };

  const completedOrders = data.status_breakdown?.completed || 0;
  const failedOrders =
    (data.status_breakdown?.failed || 0) +
    (data.status_breakdown?.cancelled || 0);
  const pendingOrders = data.status_breakdown?.pending || 0;
  const successRate =
    data.total_orders > 0 ? (completedOrders / data.total_orders) * 100 : 0;

  return (
    <div className="p-3 md:p-6 bg-bg min-h-screen">
      <PageHeader title="آمار سفارشات" className="mb-4 md:mb-6" />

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
          onClick={fetchStats}
          disabled={loading}
        >
          <RefreshCw
            className={`h-4 w-4 ${loading ? "animate-spin text-gray-500" : ""}`}
          />
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <CardStat title="کل سفارشات" value={data.total_orders} loading={loading} />
        <CardStat title="موفق" value={completedOrders} loading={loading} accent="text-green-700" />
        <CardStat title="ناموفق/لغو" value={failedOrders} loading={loading} accent="text-rose-700" />
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
          <h3 className="text-sm font-bold text-gray-900">وضعیت در انتظار</h3>
          <p className="mt-2 text-2xl font-extrabold text-amber-700">
            {loading ? "..." : formatNumber(pendingOrders)}
          </p>
          <p className="text-xs text-gray-500">pending_orders</p>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
          <h3 className="text-sm font-bold text-gray-900">نرخ موفقیت</h3>
          <p className="mt-2 text-2xl font-extrabold text-gray-900">
            {loading ? "..." : `${successRate.toFixed(2)}%`}
          </p>
          <p className="text-xs text-gray-500">success_rate</p>
        </div>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
          <h3 className="text-sm font-bold text-gray-900">ارزش کل معاملات</h3>
          <p className="mt-2 text-2xl font-extrabold text-gray-900">
            {loading ? "..." : `${formatNumber(data.total_volume)} تومان`}
          </p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
          <h3 className="text-sm font-bold text-gray-900">میانگین سفارش</h3>
          <p className="mt-2 text-2xl font-extrabold text-green-700">
            {loading ? "..." : `${formatNumber(data.average_order)} تومان`}
          </p>
        </div>
      </div>
    </div>
  );
}

function CardStat({
  title,
  value,
  loading,
  accent = "text-gray-900",
}: {
  title: string;
  value: number;
  loading: boolean;
  accent?: string;
}) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-semibold text-gray-500">{title}</p>
      <p className={`mt-2 text-2xl font-extrabold ${accent}`}>
        {loading ? "..." : value.toLocaleString("fa-IR")}
      </p>
    </div>
  );
}
