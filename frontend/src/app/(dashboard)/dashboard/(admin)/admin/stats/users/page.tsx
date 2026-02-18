"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Loader2, RefreshCw, Users } from "lucide-react";

import PageHeader from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import adminApi from "@/lib/api/admin";
import type { ApiResponse } from "@/types";

type UserStats = {
  total: number;
  new_this_month: number;
  vip: number;
  regular: number;
};

export default function AdminUserStatsPage() {
  const [stats, setStats] = useState<UserStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchStats();
  }, []);

  const fetchStats = async () => {
    setLoading(true);
    setError(null);
    try {
      // GET /api/admin/stats/users
      const res = (await adminApi.getUserStats()) as ApiResponse<UserStats>;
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

  const data: UserStats = {
    total: stats?.total || 0,
    new_this_month: stats?.new_this_month || 0,
    vip: stats?.vip || 0,
    regular: stats?.regular || 0,
  };

  return (
    <div className="p-3 md:p-6 bg-bg min-h-screen">
      <PageHeader title="آمار کاربران" className="mb-4 md:mb-6" />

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

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card title="کل کاربران" value={data.total} loading={loading} />
        <Card
          title="جدید این ماه"
          value={data.new_this_month}
          loading={loading}
          accent="text-blue-700"
        />
        <Card title="VIP" value={data.vip} loading={loading} accent="text-amber-700" />
        <Card title="عادی" value={data.regular} loading={loading} accent="text-gray-800" />
      </div>

      <div className="mt-6 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gray-900">
            <Users className="h-5 w-5 text-white" />
          </div>
          <div>
            <h3 className="text-base font-bold text-gray-900">خلاصه</h3>
            <p className="text-xs text-gray-500">
              از GET /api/admin/stats/users خوانده می‌شود؛ در نبود API از داده آزمایشی استفاده می‌شود.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Card({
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
