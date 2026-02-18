"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BadgeInfo,
  Bug,
  Info,
  Loader2,
  RefreshCw,
  Search,
  XCircle,
  Activity,
  Clock,
  Eye,
  X,
} from "lucide-react";

import DataTable, { type TableColumn } from "@/components/shared/DataTable";
import PageHeader from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import Pagination from "@/components/shared/Pagination";
import adminApi, { type AdminLog } from "@/lib/api/endpoints";
import { config } from "@/lib/config";

type LevelFilter = "all" | "info" | "warn" | "error" | "debug";

const levelConfig: Record<
  AdminLog["level"],
  {
    color: string;
    bgColor: string;
    borderColor: string;
    label: string;
    icon: React.ElementType;
    cardBg: string;
    cardBorder: string;
  }
> = {
  info: {
    color: "text-blue-600",
    bgColor: "bg-blue-50",
    borderColor: "border-blue-200",
    label: "اطلاعات",
    icon: Info,
    cardBg: "bg-gradient-to-br from-blue-50 to-blue-100/50",
    cardBorder: "border-blue-200",
  },
  warn: {
    color: "text-amber-600",
    bgColor: "bg-amber-50",
    borderColor: "border-amber-200",
    label: "هشدار",
    icon: AlertTriangle,
    cardBg: "bg-gradient-to-br from-amber-50 to-amber-100/50",
    cardBorder: "border-amber-200",
  },
  error: {
    color: "text-rose-600",
    bgColor: "bg-rose-50",
    borderColor: "border-rose-200",
    label: "خطا",
    icon: XCircle,
    cardBg: "bg-gradient-to-br from-rose-50 to-rose-100/50",
    cardBorder: "border-rose-200",
  },
  debug: {
    color: "text-slate-600",
    bgColor: "bg-slate-50",
    borderColor: "border-slate-200",
    label: "دیباگ",
    icon: Bug,
    cardBg: "bg-gradient-to-br from-slate-50 to-slate-100/50",
    cardBorder: "border-slate-200",
  },
};

const tableStyles = {
  tableClassName: "min-w-[960px] w-full border border-gray-200",
  headerRowClassName: "bg-gray-100",
  headerCellClassName:
    "px-4 py-3 text-sm font-semibold text-gray-700 border border-gray-200",
  bodyRowClassName: "hover:bg-gray-50 transition-colors",
  bodyCellClassName:
    "px-4 py-3 text-sm text-gray-900 border border-gray-200 align-top",
};

const formatDateTime = (value: string) =>
  new Intl.DateTimeFormat("fa-IR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(value));

const formatTime = (value: string) =>
  new Intl.DateTimeFormat("fa-IR", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));

export default function AdminLogsPage() {
  const [logs, setLogs] = useState<AdminLog[]>([]);
  const [selected, setSelected] = useState<AdminLog | null>(null);
  const [levelFilter, setLevelFilter] = useState<LevelFilter>("all");
  const [search, setSearch] = useState("");
  const [searchDraft, setSearchDraft] = useState("");
  const [page, setPage] = useState(1);
  const [limit] = useState(config.ui.pageSize || 10);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchLogs();
  }, [page, levelFilter]);

  const fetchLogs = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getLogs({
        page,
        limit,
        level: levelFilter === "all" ? undefined : levelFilter,
      });

      if (res.success && res.data) {
        setLogs(res.data.logs || []);
        setTotal(res.data.pagination?.total || 0);
      } else {
        setLogs([]);
        setTotal(0);
        setError(res.message || "لاگ واقعی یافت نشد");
      }
    } catch (err) {
      setLogs([]);
      setTotal(0);
      setError("خطا در برقراری ارتباط با سرور");
    } finally {
      setLoading(false);
    }
  };

  // محاسبه آمار لاگ‌ها
  const stats = useMemo(() => {
    const counts = { info: 0, warn: 0, error: 0, debug: 0 };
    logs.forEach((log) => {
      if (counts[log.level] !== undefined) {
        counts[log.level]++;
      }
    });
    return counts;
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const searchLower = search.trim().toLowerCase();
    return logs.filter((log) => {
      const matchLevel = levelFilter === "all" || log.level === levelFilter;
      const matchSearch =
        !searchLower ||
        log.message.toLowerCase().includes(searchLower) ||
        JSON.stringify(log.meta || {}).toLowerCase().includes(searchLower);
      return matchLevel && matchSearch;
    });
  }, [logs, levelFilter, search]);

  const applySearch = () => {
    setSearch(searchDraft);
    setPage(1);
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      applySearch();
    }
  };

  const columns: TableColumn<AdminLog>[] = useMemo(
    () => [
      {
        key: "level",
        header: "وضعیت",
        align: "center",
        render: (row) => {
          const config = levelConfig[row.level];
          const Icon = config.icon;
          return (
            <div className="flex items-center justify-center">
              <div
                className={`flex items-center gap-2 rounded-full px-3 py-1.5 ${config.bgColor} ${config.borderColor} border`}
              >
                <Icon className={`h-4 w-4 ${config.color}`} />
                <span className={`text-xs font-bold ${config.color}`}>
                  {config.label}
                </span>
              </div>
            </div>
          );
        },
      },
      {
        key: "timestamp",
        header: "زمان",
        render: (row) => (
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gray-100">
              <Clock className="h-4 w-4 text-gray-500" />
            </div>
            <div className="flex flex-col">
              <span className="text-sm font-semibold text-gray-900">
                {formatTime(row.timestamp)}
              </span>
              <span className="text-xs text-gray-500">
                {new Intl.DateTimeFormat("fa-IR", {
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                }).format(new Date(row.timestamp))}
              </span>
            </div>
          </div>
        ),
      },
      {
        key: "message",
        header: "پیام",
        render: (row) => (
          <div className="max-w-md">
            <p className="truncate text-sm font-medium text-gray-900">
              {row.message}
            </p>
            {!!row.meta?.path && (
              <p className="mt-0.5 truncate text-xs text-gray-500">
                مسیر: {row.meta.path as string}
              </p>
            )}
          </div>
        ),
      },
      {
        key: "meta",
        header: "کاربر",
        align: "center",
        render: (row) => {
          const userId =
            (row.meta?.userId as string | number | undefined) ??
            (row.meta?.user_id as string | number | undefined);
          return (
            <div className="flex items-center justify-center">
              {userId ? (
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-900 text-xs font-bold text-white">
                  {String(userId).slice(0, 2)}
                </div>
              ) : (
                <span className="text-xs text-gray-400">—</span>
              )}
            </div>
          );
        },
      },
      {
        key: "actions",
        header: "",
        align: "center",
        render: (row) => (
          <Button
            size="sm"
            variant="outline"
            className="h-8 w-8 rounded-lg p-0 hover:bg-gray-100"
            onClick={() => setSelected(row)}
          >
            <Eye className="h-4 w-4 text-gray-600" />
          </Button>
        ),
      },
    ],
    []
  );

  const totalPages = useMemo(
    () => Math.max(1, Math.ceil(total / limit)),
    [total, limit]
  );

  return (
    <div className="min-h-screen bg-[#f5f5f5] px-4 py-6 md:px-8">
      <PageHeader title="لاگ‌های سیستم" className="mb-6" />

      {/* کارت‌های آماری */}
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        {(["error", "warn", "info", "debug"] as const).map((level) => {
          const config = levelConfig[level];
          const Icon = config.icon;
          const isActive = levelFilter === level;
          return (
            <button
              key={level}
              onClick={() => {
                setLevelFilter(isActive ? "all" : level);
                setPage(1);
              }}
              className={`group relative overflow-hidden rounded-2xl border p-4 text-right transition-all duration-200 ${
                isActive
                  ? `${config.cardBg} ${config.cardBorder} ring-2 ring-offset-2 ${config.color.replace("text-", "ring-")}`
                  : "border-gray-200 bg-white hover:border-gray-300 hover:shadow-md"
              }`}
            >
              <div className="flex items-start justify-between">
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                    isActive ? config.bgColor : "bg-gray-100"
                  } transition-colors`}
                >
                  <Icon
                    className={`h-5 w-5 ${isActive ? config.color : "text-gray-500"}`}
                  />
                </div>
                <span
                  className={`text-3xl font-black ${isActive ? config.color : "text-gray-900"}`}
                >
                  {stats[level].toLocaleString("fa-IR")}
                </span>
              </div>
              <p
                className={`mt-3 text-sm font-semibold ${
                  isActive ? config.color : "text-gray-600"
                }`}
              >
                {config.label}
              </p>
              {isActive && (
                <div className="absolute bottom-0 left-0 right-0 h-1 bg-current opacity-30" />
              )}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="mb-4 flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-800">
          <AlertTriangle className="h-5 w-5 flex-shrink-0" />
          <span className="text-sm">{error}</span>
        </div>
      )}

      {/* بخش جستجو و فیلتر */}
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-1 items-center gap-2">
          <div className="relative flex-1 md:max-w-md">
            <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <Input
              placeholder="جستجو در پیام‌ها..."
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              onKeyDown={handleKeyPress}
              className="h-10 rounded-xl border-gray-200 bg-white pr-10 text-sm focus:border-gray-300 focus:ring-0"
            />
          </div>
          <Button
            onClick={applySearch}
            disabled={loading}
            className="h-10 rounded-xl bg-gray-900 px-4 text-sm font-medium text-white hover:bg-gray-800"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              "جستجو"
            )}
          </Button>
        </div>

        <div className="flex items-center gap-2">
          {levelFilter !== "all" && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setLevelFilter("all");
                setPage(1);
              }}
              className="h-9 gap-2 rounded-lg border-gray-200 text-xs"
            >
              <X className="h-3 w-3" />
              حذف فیلتر
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={fetchLogs}
            disabled={loading}
            className="h-9 gap-2 rounded-lg border-gray-200 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            بروزرسانی
          </Button>
        </div>
      </div>

      {/* جدول لاگ‌ها */}
      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gray-900">
              <Activity className="h-4 w-4 text-white" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-gray-900">رخدادهای سیستم</h3>
              <p className="text-xs text-gray-500">
                {total.toLocaleString("fa-IR")} رخداد ثبت شده
              </p>
            </div>
          </div>
          {loading && (
            <div className="flex items-center gap-2 text-xs text-gray-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              در حال دریافت...
            </div>
          )}
        </div>

        <DataTable
          columns={columns}
          data={filteredLogs}
          getRowKey={(row) => row.id ?? `${row.timestamp}-${row.message}`}
          loading={loading}
          loadingText="در حال بارگذاری لاگ‌ها..."
          tableClassName={tableStyles.tableClassName}
          headerRowClassName={tableStyles.headerRowClassName}
          headerCellClassName={tableStyles.headerCellClassName}
          bodyRowClassName={tableStyles.bodyRowClassName}
          bodyCellClassName={tableStyles.bodyCellClassName}
          emptyText={
            <div className="flex flex-col items-center gap-2 py-8 text-gray-500">
              <BadgeInfo className="h-8 w-8 text-gray-300" />
              <p className="text-sm">لاگی یافت نشد</p>
            </div>
          }
        />

        {/* صفحه‌بندی */}
        <Pagination
          page={page}
          totalPages={totalPages}
          totalItems={total}
          pageSize={limit}
          onPageChange={setPage}
          canPrev={page > 1}
          canNext={page < totalPages}
        />
      </div>

      {/* مودال جزئیات */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
              <div className="flex items-center gap-3">
                {(() => {
                  const config = levelConfig[selected.level];
                  const Icon = config.icon;
                  return (
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-xl ${config.bgColor}`}
                    >
                      <Icon className={`h-5 w-5 ${config.color}`} />
                    </div>
                  );
                })()}
                <div>
                  <h3 className="font-bold text-gray-900">جزئیات لاگ</h3>
                  <p className="text-xs text-gray-500">
                    {formatDateTime(selected.timestamp)}
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelected(null)}
                className="h-8 w-8 rounded-lg p-0"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="space-y-4 p-5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-500">
                  پیام
                </label>
                <p className="text-sm text-gray-900">{selected.message}</p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-gray-500">
                    سطح
                  </label>
                  {(() => {
                    const config = levelConfig[selected.level];
                    const Icon = config.icon;
                    return (
                      <div
                        className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 ${config.bgColor} ${config.borderColor} border`}
                      >
                        <Icon className={`h-4 w-4 ${config.color}`} />
                        <span className={`text-xs font-bold ${config.color}`}>
                          {config.label}
                        </span>
                      </div>
                    );
                  })()}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-gray-500">
                    کاربر
                  </label>
                  <p className="text-sm font-medium text-gray-900">
                    {(selected.meta?.userId as string | number | undefined) ??
                      (selected.meta?.user_id as string | number | undefined) ??
                      "—"}
                  </p>
                </div>
              </div>

              <div>
                <label className="mb-2 block text-xs font-semibold text-gray-500">
                  متادیتا
                </label>
                <pre className="max-h-48 overflow-auto rounded-xl bg-gray-900 p-4 text-xs text-gray-100">
                  {JSON.stringify(selected.meta ?? {}, null, 2)}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
