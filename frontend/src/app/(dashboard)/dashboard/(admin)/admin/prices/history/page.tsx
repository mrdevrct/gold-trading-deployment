"use client";

import { useState } from "react";
import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";

import { PriceHistoryChart } from "@/components/admin/prices/PriceHistoryChart";
import { PriceHistoryTable } from "@/components/admin/prices/PriceHistoryTable";
import PageHeader from "@/components/shared/PageHeader";
import Pagination from "@/components/shared/Pagination";
import { Button } from "@/components/ui/button";
import { PRODUCT_TYPES, getProductLabel } from "@/lib/constants/products";
import useAdminPriceHistory from "@/hooks/useAdminPriceHistory";

const HOURS_OPTIONS = [6, 12, 24, 48, 72];

export default function AdminPriceHistoryPage() {
  const [productType, setProductType] = useState(PRODUCT_TYPES[0]);
  const {
    tableData,
    chartData,
    loading,
    paginationLoading,
    error,
    hours,
    setHours,
    refresh,
    pagination,
    setPage,
  } = useAdminPriceHistory(productType, 24);

  const safeTotalPages = Math.max(1, pagination.totalPages || 1);
  const isPaginationDisabled = loading || paginationLoading;

  return (
    <div className="p-3 md:p-6 bg-bg min-h-screen">
      <PageHeader title="تاریخچه قیمت‌ها" className="mb-4 md:mb-6" />

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-700 shadow-sm">
          <AlertTriangle className="h-5 w-5" />
          <span className="text-sm font-semibold">{error}</span>
        </div>
      )}

      <div className="mb-3 flex flex-col gap-3">
        <div className="flex flex-wrap gap-2 overflow-x-auto rounded-2xl border border-gray-200 bg-white/80 p-3">
          {PRODUCT_TYPES.map((pt) => (
            <button
              key={pt}
              onClick={() => setProductType(pt)}
              className={`rounded-lg border px-3 py-2 text-sm font-semibold ${
                productType === pt
                  ? "border-amber-400 bg-amber-50 text-amber-800"
                  : "border-gray-200 bg-white text-gray-700 hover:border-amber-200"
              }`}
            >
              {getProductLabel(pt)}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-white/80 px-3 py-2 md:justify-end">
          <div className="flex items-center gap-2 text-sm text-gray-700">
            بازه زمانی:
            <select
              className="rounded-lg border border-gray-200 bg-white px-2 py-1 text-sm"
              value={hours}
              onChange={(e) => setHours(Number(e.target.value))}
            >
              {HOURS_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt} ساعت
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              className="rounded-lg"
              onClick={() => refresh(productType, hours, pagination.page)}
              disabled={loading}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-gray-500" : ""}`} />
            </Button>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="mb-2 flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-gray-500">محصول</div>
            <div className="text-base font-bold text-gray-900">{getProductLabel(productType)}</div>
            <div className="text-xs text-gray-400">{productType}</div>
          </div>
          {loading && <Loader2 className="h-5 w-5 animate-spin text-gray-500" />}
        </div>
        <PriceHistoryChart data={chartData} />
      </div>

      <div className="mt-4">
        <PriceHistoryTable data={tableData} />
        <div className="relative">
          {paginationLoading && (
            <div className="absolute inset-0 flex items-center justify-center bg-white/60 backdrop-blur-sm z-10">
              <Loader2 className="h-5 w-5 animate-spin text-amber-600" />
            </div>
          )}
          <Pagination
            page={pagination.page}
            totalPages={safeTotalPages}
            totalItems={pagination.total}
            pageSize={pagination.limit}
            onPageChange={setPage}
            canNext={!isPaginationDisabled && pagination.page < safeTotalPages}
            canPrev={!isPaginationDisabled && pagination.page > 1}
          />
        </div>
      </div>
    </div>
  );
}
