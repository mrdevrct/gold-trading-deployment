"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, BarChart3, Loader2, RefreshCw, Users } from "lucide-react";

import PageHeader from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import adminApi, { type AdminStats } from "@/lib/api/admin";

const formatCurrency = (value: number) =>
  `${(value || 0).toLocaleString("fa-IR")} تومان`;

export default function AdminStatsPage() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchStats();
  }, []);

  const fetchStats = async () => {
    setLoading(true);
    setError(null);
    try {
      // GET /api/admin/stats/overview
      const res = await adminApi.getStats();
      if (res.success && res.data) {
        setStats(res.data);
      } else {
        setStats(null);
        setError(res.message || "آمار دریافت نشد.");
      }
    } catch (err) {
      setStats(null);
      setError("خطا در ارتباط با سرور");
    } finally {
      setLoading(false);
    }
  };

  const overview = stats?.users || { total: 0, active: 0, vip: 0 };
  const orders = stats?.orders || {
    total_orders: 0,
    status_breakdown: {},
    total_volume: 0,
    average_order: 0,
  };

  const statCards = useMemo(
    () => [
      {
        title: "کل کاربران",
        value: overview.total,
        icon: <Users className="h-5 w-5 text-white" />,
        accent: "bg-gray-900",
        sub: "کاربران ثبت‌نام شده",
      },
      {
        title: "کاربران فعال",
        value: overview.active,
        accent: "bg-green-100 text-green-800",
        sub: "۳۰ روز اخیر",
      },
      {
        title: "VIP",
        value: overview.vip,
        accent: "bg-amber-100 text-amber-800",
        sub: "کاربران با سطح VIP",
      },
      {
        title: "کل سفارشات",
        value: orders.total_orders,
        accent: "bg-blue-100 text-blue-800",
        sub: "تمام وضعیت‌ها",
      },
    ],
    [orders.total_orders, overview.active, overview.total, overview.vip]
  );

  return (
    <div className="p-3 md:p-6 bg-bg min-h-screen">
      <PageHeader title="آمار سیستم" className="mb-4 md:mb-6" />

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-700 shadow-sm">
          <AlertTriangle className="h-5 w-5" />
          <span className="text-sm font-semibold">{error}</span>
        </div>
      )}

      <div className="mb-4 flex items-center justify-end gap-2">
        <Button
          variant="outline"
          className="rounded-lg"
          onClick={fetchStats}
          disabled={loading}
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-gray-500" : ""}`} />
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {statCards.map((card) => (
          <div
            key={card.title}
            className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-gray-500">{card.title}</p>
                <p className="mt-2 text-2xl font-extrabold text-gray-900">
                  {loading ? "..." : card.value.toLocaleString("fa-IR")}
                </p>
                <p className="text-xs text-gray-500">{card.sub}</p>
              </div>
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                  card.icon ? "bg-gray-900" : card.accent
                }`}
              >
                {card.icon ?? <BarChart3 className="h-5 w-5 text-gray-700" />}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-gray-900">وضعیت سفارشات</h3>
              <p className="text-xs text-gray-500">تفکیک وضعیت سفارش‌ها</p>
            </div>
            {loading && <Loader2 className="h-4 w-4 animate-spin text-gray-500" />}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
            {(["pending", "processing", "completed", "failed", "cancelled"] as const).map(
              (status) => (
                <div
                  key={status}
                  className="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2"
                >
                  <span className="font-semibold text-gray-800">{status}</span>
                  <span className="font-bold text-gray-900">
                    {(orders.status_breakdown?.[status] || 0).toLocaleString("fa-IR")}
                  </span>
                </div>
              )
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-gray-900">حجم معاملات</h3>
              <p className="text-xs text-gray-500">جمع و میانگین ارزش سفارش‌ها</p>
            </div>
            {loading && <Loader2 className="h-4 w-4 animate-spin text-gray-500" />}
          </div>
          <div className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between rounded-lg bg-green-50 px-3 py-2 text-green-800">
              <span className="font-semibold">ارزش کل</span>
              <span className="font-bold">
                {loading ? "..." : formatCurrency(orders.total_volume || 0)}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-blue-50 px-3 py-2 text-blue-800">
              <span className="font-semibold">میانگین سفارش</span>
              <span className="font-bold">
                {loading ? "..." : formatCurrency(orders.average_order || 0)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
