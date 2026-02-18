"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  Trash2,
  XCircle,
} from "lucide-react";

import PageHeader from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import adminApi, {
  type Extension,
  type ExtensionHealth,
} from "@/lib/api/admin";
import { extractErrorMessage, type ApiClientError } from "@/lib/api/client";

interface ExtensionWithHealth extends Extension {
  health?: ExtensionHealth;
  loadingHealth?: boolean;
}

const fallbackExtensions: ExtensionWithHealth[] = [
  {
    extId: "ext-gateway-main",
    registeredAt: Date.now() - 1000 * 60 * 60 * 5,
    lastActivity: Date.now() - 1000 * 60 * 2,
    status: "active",
    metadata: { vendor: "backend-sim", version: "1.0.0" },
    health: {
      healthy: true,
      status: "online",
      lastActivity: Date.now() - 1000 * 60 * 2,
      timeSinceActivity: 120,
    },
  },
  {
    extId: "ext-gateway-backup",
    registeredAt: Date.now() - 1000 * 60 * 60 * 24,
    lastActivity: Date.now() - 1000 * 60 * 20,
    status: "stale",
    metadata: { vendor: "backend-sim", version: "0.9.4" },
    health: {
      healthy: false,
      status: "stale",
      lastActivity: Date.now() - 1000 * 60 * 20,
      timeSinceActivity: 1200,
    },
  },
];

const formatTimestamp = (timestamp?: number | null) => {
  if (!Number.isFinite(timestamp)) return "—";
  return new Intl.DateTimeFormat("fa-IR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(timestamp as number));
};

const formatTimeSince = (seconds?: number | null) => {
  if (seconds == null || !Number.isFinite(seconds)) return "—";
  if (seconds < 0) return "—";
  if (seconds < 60) return `${seconds} ثانیه پیش`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} دقیقه پیش`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} ساعت پیش`;
  return `${Math.floor(seconds / 86400)} روز پیش`;
};

const getStatusBadge = (status: string) => {
  switch (status) {
    case "online":
    case "active":
      return {
        className: "bg-emerald-100 text-emerald-800",
        icon: CheckCircle2,
        label: "آنلاین",
      };
    case "stale":
      return {
        className: "bg-amber-100 text-amber-800",
        icon: AlertCircle,
        label: "غیرفعال موقت",
      };
    case "offline":
    case "inactive":
      return {
        className: "bg-gray-100 text-gray-700",
        icon: XCircle,
        label: "آفلاین",
      };
    case "error":
      return {
        className: "bg-rose-100 text-rose-800",
        icon: XCircle,
        label: "خطا",
      };
    default:
      return {
        className: "bg-gray-100 text-gray-700",
        icon: Activity,
        label: status,
      };
  }
};

export default function ExtensionsPage() {
  const [extensions, setExtensions] = useState<ExtensionWithHealth[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Fetch extensions list
  // Endpoint: GET /api/admin/extensions
  const fetchExtensions = async (showRefreshing = false) => {
    try {
      if (showRefreshing) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      const response = await adminApi.getExtensions();

      if (response.success && response.data) {
        setExtensions(response.data.map((ext) => ({ ...ext })));
      } else {
        setError(response.message || "خطا در دریافت لیست افزونه‌ها");
        setExtensions(fallbackExtensions);
      }
    } catch (err) {
      console.error("Error fetching extensions:", err);
      setError(extractErrorMessage(err as ApiClientError));
      setExtensions(fallbackExtensions);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Fetch health status for a specific extension
  // Endpoint: GET /api/admin/extensions/:extId/health
  const fetchExtensionHealth = async (extId: string) => {
    try {
      setExtensions((prev) =>
        prev.map((ext) =>
          ext.extId === extId ? { ...ext, loadingHealth: true } : ext
        )
      );

      const response = await adminApi.getExtensionHealth(extId);

      if (response.success && response.data) {
        setExtensions((prev) =>
          prev.map((ext) =>
            ext.extId === extId
              ? { ...ext, health: response.data, loadingHealth: false }
              : ext
          )
        );
      }
    } catch (err) {
      console.error(`Error fetching health for ${extId}:`, err);

      setExtensions((prev) =>
        prev.map((ext) =>
          ext.extId === extId ? { ...ext, loadingHealth: false } : ext
        )
      );
    }
  };

  // Unregister extension
  // Endpoint: DELETE /api/admin/extensions/:extId
  const handleUnregister = async (extId: string) => {
    if (!confirm(`آیا از حذف افزونه ${extId} اطمینان دارید؟`)) {
      return;
    }

    try {
      setDeletingId(extId);

      const response = await adminApi.unregisterExtension(extId);

      if (response.success) {
        // Remove from local state
        setExtensions((prev) => prev.filter((ext) => ext.extId !== extId));
      } else {
        alert("خطا در حذف افزونه");
      }
    } catch (err) {
      console.error(`Error unregistering ${extId}:`, err);
      alert("خطا در برقراری ارتباط با سرور");
    } finally {
      setDeletingId(null);
    }
  };

  useEffect(() => {
    fetchExtensions();
  }, []);

  return (
    <div className="p-3 md:p-6 bg-bg min-h-screen">
      <PageHeader title="مدیریت افزونه‌ها" className="mb-4 md:mb-6" />

      {/* Header Actions */}
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
          <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
            <Activity size={22} />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-semibold text-gray-500">
              تعداد افزونه‌ها
            </p>
            <div className="flex items-center gap-2">
              <span className="text-2xl font-extrabold text-gray-900">
                {extensions.length.toLocaleString("fa-IR")}
              </span>
              <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                {
                  extensions.filter(
                    (ext) =>
                      ext.health?.status === "online" || ext.status === "active"
                  ).length
                }{" "}
                فعال
              </span>
            </div>
          </div>
        </div>

        <Button
          size="sm"
          className="rounded-lg px-4"
          disabled={refreshing}
          onClick={() => fetchExtensions(true)}
        >
          {refreshing ? (
            <span className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              در حال بروزرسانی
            </span>
          ) : (
            <span className="flex items-center gap-2">
              <RefreshCw className="h-4 w-4" />
              بروزرسانی
            </span>
          )}
        </Button>
      </div>

      {/* Error State */}
      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-semibold text-rose-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-5 w-5" />
            {error}
          </div>
        </div>
      )}

      {/* Loading State */}
      {loading ? (
        <div className="rounded-xl border border-gray-200 bg-white p-6 text-center text-sm font-semibold text-gray-600 shadow-sm">
          <Loader2 className="mx-auto mb-2 h-6 w-6 animate-spin text-blue-600" />
          در حال بارگذاری افزونه‌ها...
        </div>
      ) : extensions.length === 0 ? (
        /* Empty State */
        <div className="flex items-center justify-center gap-3 rounded-xl border border-dashed border-gray-300 bg-white p-8 text-sm font-semibold text-gray-600 shadow-sm">
          <Activity className="h-6 w-6 text-blue-500" />
          هیچ افزونه‌ای ثبت نشده است.
        </div>
      ) : (
        /* Extensions Grid */
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {extensions.map((ext) => {
            const healthStatus = ext.health?.status || ext.status;
            const statusInfo = getStatusBadge(healthStatus);
            const StatusIcon = statusInfo.icon;

            return (
              <div
                key={ext.extId}
                className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm transition-all hover:shadow-md"
              >
                {/* Extension Header */}
                <div className="mb-4 flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
                      <Activity size={20} />
                    </div>
                    <div>
                      <h3 className="text-base font-extrabold text-gray-900">
                        {ext.extId}
                      </h3>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${statusInfo.className}`}
                      >
                        <StatusIcon size={14} />
                        {statusInfo.label}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Extension Details */}
                <div className="space-y-3 border-t border-gray-100 pt-4">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold text-gray-600">
                      زمان ثبت:
                    </span>
                    <span className="font-bold text-gray-900">
                      {formatTimestamp(ext.registeredAt)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold text-gray-600">
                      آخرین فعالیت:
                    </span>
                    <span className="font-bold text-gray-900">
                      {formatTimestamp(ext.lastActivity)}
                    </span>
                  </div>

                  {ext.health && (
                    <>
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-semibold text-gray-600">
                          وضعیت سلامت:
                        </span>
                        <span
                          className={`rounded-full px-2 py-1 text-xs font-bold ${
                            ext.health.healthy
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {ext.health.healthy ? "سالم" : "ناسالم"}
                        </span>
                      </div>

                      {ext.health.timeSinceActivity !== undefined && (
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-semibold text-gray-600">
                            زمان از آخرین فعالیت:
                          </span>
                          <span className="flex items-center gap-1 font-bold text-gray-900">
                            <Clock size={14} />
                            {formatTimeSince(ext.health.timeSinceActivity)}
                          </span>
                        </div>
                      )}
                    </>
                  )}

                  {ext.loadingHealth && (
                    <div className="flex items-center justify-center gap-2 text-xs font-semibold text-blue-600">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      در حال دریافت وضعیت سلامت...
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div className="mt-4 flex gap-2 border-t border-gray-100 pt-4">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="flex-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
                    disabled={ext.loadingHealth}
                    onClick={() => fetchExtensionHealth(ext.extId)}
                  >
                    {ext.loadingHealth ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <span className="flex items-center gap-2">
                        <RefreshCw className="h-4 w-4" />
                        بررسی سلامت
                      </span>
                    )}
                  </Button>

                  <Button
                    size="sm"
                    variant="secondary"
                    className="rounded-lg bg-rose-600 hover:bg-rose-700 text-white"
                    disabled={deletingId === ext.extId}
                    onClick={() => handleUnregister(ext.extId)}
                  >
                    {deletingId === ext.extId ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
