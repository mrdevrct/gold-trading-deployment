"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";

import PageHeader from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import adminApi from "@/lib/api/admin";
import type { ApiResponse } from "@/types";

type RevenueStats = {
  total_system_fee: number;
  total_user_fee: number;
  total_revenue: number;
  total_volume: number;
  total_orders: number;
};

const fmt = (v: number) => v.toLocaleString("fa-IR");

export default function AdminRevenuePage() {
  const [stats, setStats] = useState<RevenueStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchRevenue();
  }, []);

  const fetchRevenue = async () => {
    setLoading(true);
    setError(null);
    try {
      // GET /api/admin/stats/revenue
      const res = (await adminApi.getRevenueStats()) as ApiResponse<RevenueStats>;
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

  const data: RevenueStats = {
    total_system_fee: stats?.total_system_fee || 0,
    total_user_fee: stats?.total_user_fee || 0,
    total_revenue: stats?.total_revenue || 0,
    total_volume: stats?.total_volume || 0,
    total_orders: stats?.total_orders || 0,
  };

  return (
    <div className="p-3 md:p-6 bg-bg min-h-screen">
      <PageHeader title="آمار درآمد" className="mb-4 md:mb-6" />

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
          onClick={fetchRevenue}
          disabled={loading}
        >
          <RefreshCw
            className={`h-4 w-4 ${loading ? "animate-spin text-gray-500" : ""}`}
          />
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="کل درآمد" value={`${fmt(data.total_revenue)} تومان`} loading={loading} />
        <Card title="حجم معاملات" value={`${fmt(data.total_volume)} تومان`} loading={loading} />
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <Card title="کارمزد سیستم" value={`${fmt(data.total_system_fee)} تومان`} loading={loading} />
        <Card title="کارمزد کاربران" value={`${fmt(data.total_user_fee)} تومان`} loading={loading} />
        <Card title="تعداد سفارش" value={fmt(data.total_orders)} loading={loading} />
      </div>
    </div>
  );
}

function Card({
  title,
  value,
  loading,
}: {
  title: string;
  value: string;
  loading: boolean;
}) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-semibold text-gray-500">{title}</p>
      <p className="mt-2 text-2xl font-extrabold text-gray-900">
        {loading ? "..." : value}
      </p>
    </div>
  );
}
