"use client";

import { useCallback, useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, Loader2, RefreshCw } from "lucide-react";

import DataTable, { type TableColumn } from "@/components/shared/DataTable";
import PageHeader from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import { getProductLabel } from "@/lib/constants/products";
import useAdminPrices, { type AdminPriceWithProduct } from "@/hooks/useAdminPrices";
import {
  extractSitePrices,
  formatNumber,
  formatTimestamp,
  getSourceLabel,
} from "@/components/admin/prices/priceHelpers";

function getLastUpdate(row: AdminPriceWithProduct) {
  return (
    row.best_price?.timestamp ||
    row.timestamp ||
    row.sources?.[0]?.scraped_at ||
    row.sources?.[0]?.created_at
  );
}

function getIsActive(row: AdminPriceWithProduct) {
  return (row.best_price?.isAvailable ?? row.isAvailable) ?? false;
}

export default function AdminPricesPage() {
  const { prices, loading, refreshing, error, fetchPrices, refreshPrices } = useAdminPrices();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const toggleExpanded = useCallback((product: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(product)) {
        next.delete(product);
      } else {
        next.add(product);
      }
      return next;
    });
  }, []);

  const sortedPrices = useMemo(
    () =>
      [...prices].sort((a, b) =>
        getProductLabel(a.product).localeCompare(getProductLabel(b.product), "fa")
      ),
    [prices]
  );

  const lastUpdatedIso = useMemo(() => {
    let latest = 0;
    prices.forEach((row) => {
      const ts =
        (row.best_price?.updatedAt as number | undefined) ||
        (row.best_price?.timestamp ? new Date(row.best_price.timestamp).getTime() : 0) ||
        (row.timestamp ? new Date(row.timestamp).getTime() : 0);
      if (ts && ts > latest) latest = ts;
    });
    return latest ? new Date(latest).toISOString() : null;
  }, [prices]);

  const columns = useMemo<TableColumn<AdminPriceWithProduct>[]>(
    () => [
      {
        key: "product",
        header: "محصول",
        render: (row) => (
          <div className="flex flex-col gap-1">
            <div className="font-semibold text-gray-900">{getProductLabel(row.product)}</div>
            <div className="text-xs font-semibold text-gray-500">{row.product}</div>
          </div>
        ),
      },
      {
        key: "best_price",
        header: "بهترین قیمت",
        align: "center",
        render: (row) => {
          const bestPrice = row.best_price;
          const source =
            bestPrice?.source || row.sources?.find((s) => s.is_best_price)?.source || undefined;
          return (
            <div className="flex flex-col items-center gap-1">
              <div className="text-base font-black text-gray-900">
                {formatNumber(bestPrice?.value)}
              </div>
              <div className="text-xs font-semibold text-gray-500">
                {source ? `از ${getSourceLabel(source)}` : "-"}
              </div>
            </div>
          );
        },
      },
      {
        key: "status",
        header: "وضعیت",
        align: "center",
        render: (row) => {
          const active = getIsActive(row);
          return (
            <span
              className={`inline-flex items-center justify-center rounded-full px-3 py-1 text-xs font-bold shadow ${
                active ? "bg-green-100 text-green-800" : "bg-rose-100 text-rose-700"
              }`}
            >
              {active ? "فعال" : "غیرفعال"}
            </span>
          );
        },
      },
      {
        key: "last_update",
        header: "آخرین آپدیت",
        align: "center",
        render: (row) => (
          <div className="text-sm font-semibold text-gray-700">
            {formatTimestamp(getLastUpdate(row))}
          </div>
        ),
      },
      {
        key: "site_prices",
        header: "قیمت سایت‌ها",
        render: (row) => {
          const sitePrices = extractSitePrices(row).slice(0, 6);
          if (sitePrices.length === 0) return <span className="text-sm text-gray-500">-</span>;
          return (
            <div className="grid min-w-[260px] grid-cols-2 gap-x-4 gap-y-1">
              {sitePrices.map((item) => (
                <div
                  key={`${row.product}-${item.source}`}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <span className="truncate font-semibold text-gray-600">
                    {getSourceLabel(item.source)}
                  </span>
                  <span className="shrink-0 font-bold text-gray-900">
                    {formatNumber(item.price)}
                  </span>
                </div>
              ))}
            </div>
          );
        },
      },
      {
        key: "actions",
        header: "جزئیات",
        align: "center",
        render: (row) => {
          const isExpanded = expanded.has(row.product);
          return (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-lg px-3"
              onClick={() => toggleExpanded(row.product)}
            >
              {isExpanded ? (
                <span className="flex items-center gap-2">
                  <ChevronUp className="h-4 w-4" />
                  بستن
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <ChevronDown className="h-4 w-4" />
                  نمایش
                </span>
              )}
            </Button>
          );
        },
      },
    ],
    [expanded, toggleExpanded]
  );

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg">
        <div className="text-center">
          <div className="mx-auto h-12 w-12 animate-spin rounded-full border-b-2 border-yellow-400" />
          <p className="mt-4 text-black">در حال بارگذاری قیمت‌ها...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-3 md:p-6 bg-bg min-h-screen">
      <PageHeader title="مدیریت قیمت‌ها" className="mb-4 md:mb-6" />

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-700 shadow-sm">
          <AlertTriangle className="h-5 w-5" />
          <span className="text-sm font-semibold">{error}</span>
        </div>
      )}

      <div className="mb-4 rounded-2xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-gray-500">آخرین بروزرسانی</span>
            <span className="text-sm font-bold text-gray-900">
              {lastUpdatedIso ? formatTimestamp(lastUpdatedIso) : "-"}
            </span>
            <span className="text-xs text-gray-500">تعداد محصولات: {prices.length}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              className="rounded-lg"
              onClick={() => fetchPrices()}
              disabled={refreshing}
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? "animate-spin text-gray-500" : ""}`}
              />
            </Button>
            <Button
              className="rounded-lg"
              onClick={refreshPrices}
              disabled={refreshing}
            >
              {refreshing ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  در حال رفرش
                </span>
              ) : (
                "رفرش قیمت‌ها"
              )}
            </Button>
          </div>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={sortedPrices}
        getRowKey={(row) => row.product}
        loading={refreshing}
        loadingText="در حال بروزرسانی..."
        tableClassName="min-w-[1300px] w-full border border-gray-200 bg-white"
        headerRowClassName="bg-gray-100"
        headerCellClassName="px-4 py-3 text-sm font-bold text-gray-900 border border-gray-200"
        bodyRowClassName="hover:bg-gray-50 transition-colors divide-y divide-gray-100"
        bodyCellClassName="px-4 py-3 text-sm text-gray-800 border border-gray-200 align-middle"
        emptyText="محصولی یافت نشد"
        isSubRowOpen={(row) => expanded.has(row.product)}
        subRowRowClassName="bg-gray-50/60"
        subRowCellClassName="p-0"
        renderSubRow={(row) => {
          const bestPrice = row.best_price;
          const lastUpdate = getLastUpdate(row);
          const isActive = getIsActive(row);
          const sitePrices = extractSitePrices(row);
          return (
            <div className="p-4">
              <div className="mb-3 grid gap-3 md:grid-cols-2 lg:grid-cols-[1.2fr_1fr]">
                <div className="rounded-xl border border-amber-200 bg-white p-4 shadow-inner">
                  <div className="mb-1 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <span className="text-xs font-bold text-amber-700">باکس بهترین قیمت</span>
                    <span className="text-[10px] text-gray-500">
                      آخرین آپدیت: {formatTimestamp(lastUpdate)}
                    </span>
                  </div>
                  <div className="break-words text-2xl font-black text-gray-900">
                    {formatNumber(bestPrice?.value)}
                  </div>
                  <div className="mt-1 truncate text-sm text-gray-600">
                    منبع: {getSourceLabel(bestPrice?.source)}
                  </div>
                  <div className="mt-2 text-xs text-gray-500">
                    وضعیت: {isActive ? "قابل معامله" : "غیرفعال"}
                  </div>
                </div>

                <div className="rounded-xl border border-gray-200 bg-white p-4">
                  <div className="text-xs font-semibold text-gray-600">جزئیات</div>
                  <div className="mt-2 space-y-1 text-sm text-gray-700">
                    <div className="break-words">
                      <span className="font-medium">کلید محصول:</span> {row.product}
                    </div>
                    <div className="break-words">
                      <span className="font-medium">آخرین زمان:</span>{" "}
                      {formatTimestamp(lastUpdate)}
                    </div>
                    <div className="truncate">
                      <span className="font-medium">سورس انتخاب شده:</span>{" "}
                      {bestPrice?.source ? getSourceLabel(bestPrice.source) : "-"}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mb-2 text-xs font-bold text-gray-600">قیمت ۶ سایت</div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {sitePrices.length > 0 ? (
                  sitePrices.slice(0, 6).map((item) => (
                    <div
                      key={`${row.product}-${item.source}`}
                      className="rounded-xl border border-gray-200 bg-white p-3 text-sm shadow-sm"
                    >
                      <div className="flex min-w-0 items-center justify-between gap-2">
                        <span className="truncate font-semibold text-gray-900">
                          {getSourceLabel(item.source)}
                        </span>
                        <span className="shrink-0 text-[11px] text-gray-500">{item.source}</span>
                      </div>
                      <div className="mt-2 break-words text-lg font-black text-gray-900">
                        {formatNumber(item.price)}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="col-span-full rounded-xl border border-dashed border-gray-300 bg-white p-4 text-center text-sm text-gray-600">
                    دیتای منبعی در دسترس نیست
                  </div>
                )}
              </div>
            </div>
          );
        }}
      />
    </div>
  );
}
