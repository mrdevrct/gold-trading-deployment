"use client";

import { AlertTriangle, CheckCircle2 } from "lucide-react";

import PageHeader from "@/components/shared/PageHeader";

import TradingFlagsSummary from "./components/TradingFlagsSummary";
import TradingFlagsTable from "./components/TradingFlagsTable";
import SystemDefaultsCard from "./components/SystemDefaultsCard";
import TradingStatusCard from "./components/TradingStatusCard";
import useTradingAdmin, { formatDateTime } from "./useTradingAdmin";

export default function TradingAdminPage() {
  const {
    status,
    flags,
    reasonDrafts,
    setReasonDrafts,
    loading,
    refreshing,
    savingStatus,
    flagSaving,
    nextOpenAtInput,
    setNextOpenAtInput,
    feedback,
    fetchData,
    handleStatusChange,
    handleFlagUpdate,
    enabledCount,
  } = useTradingAdmin();

  const handleReasonChange = (productType: string, value: string) =>
    setReasonDrafts((prev) => ({ ...prev, [productType]: value }));

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg">
        <div className="text-center">
          <div className="mx-auto h-12 w-12 animate-spin rounded-full border-b-2 border-yellow-400" />
          <p className="mt-4 text-black">در حال بارگذاری تنظیمات معاملات...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-3 md:p-6 bg-bg min-h-screen">
      <PageHeader title="تنظیمات معاملات" className="mb-4 md:mb-6" />

      {feedback && (
        <div
          className={`mb-4 flex items-center gap-3 rounded-2xl border p-4 shadow-sm ${
            feedback.type === "error"
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-green-200 bg-green-50 text-green-700"
          }`}
        >
          {feedback.type === "error" ? (
            <AlertTriangle className="h-5 w-5" />
          ) : (
            <CheckCircle2 className="h-5 w-5" />
          )}
          <span className="text-sm font-semibold">{feedback.text}</span>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <TradingStatusCard
          status={status}
          refreshing={refreshing}
          savingStatus={savingStatus}
          nextOpenAtInput={nextOpenAtInput}
          onNextOpenAtChange={setNextOpenAtInput}
          onToggleStatus={handleStatusChange}
          onRefresh={() => fetchData(false)}
          formatDateTime={formatDateTime}
        />
        <TradingFlagsSummary total={flags.length} enabled={enabledCount} />
        <SystemDefaultsCard />
      </div>

      <div className="mt-6 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-gray-900">
              دسترس‌پذیری محصولات
            </h3>
            <p className="text-sm text-gray-600">
              هر ردیف با PUT /api/admin/trading/flags/:productType به‌روزرسانی
              می‌شود.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-gray-500">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 font-semibold text-emerald-700">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              خرید
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-1 font-semibold text-indigo-700">
              <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" />
              فروش
            </span>
          </div>
        </div>

        <TradingFlagsTable
          flags={flags}
          flagSaving={flagSaving}
          reasonDrafts={reasonDrafts}
          onReasonChange={handleReasonChange}
          onFlagUpdate={handleFlagUpdate}
          refreshing={refreshing}
          formatDateTime={formatDateTime}
        />
      </div>
    </div>
  );
}
