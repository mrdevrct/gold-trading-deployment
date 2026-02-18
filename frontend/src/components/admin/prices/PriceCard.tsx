import { ChevronDown, ChevronUp } from "lucide-react";
import { useMemo } from "react";

import { getProductLabel } from "@/lib/constants/products";
import {
  extractSitePrices,
  formatNumber,
  formatTimestamp,
  getSourceLabel,
} from "./priceHelpers";
import type { AdminPriceWithProduct } from "@/hooks/useAdminPrices";

interface PriceCardProps {
  row: AdminPriceWithProduct;
  expanded: boolean;
  onToggle: (product: string) => void;
}

export function PriceCard({ row, expanded, onToggle }: PriceCardProps) {
  const sitePrices = useMemo(() => extractSitePrices(row), [row]);
  const bestPrice = row.best_price;
  const lastUpdate =
    bestPrice?.timestamp ||
    row.timestamp ||
    row.sources?.[0]?.scraped_at ||
    row.sources?.[0]?.created_at;
  const isActive = (bestPrice?.isAvailable ?? row.isAvailable) ?? false;

  return (
    <div className="rounded-2xl border border-gray-200 bg-white shadow-sm transition hover:shadow-md">
      <button
        type="button"
        onClick={() => onToggle(row.product)}
        className="flex w-full flex-col gap-3 p-4 text-right sm:flex-row sm:items-center sm:justify-between sm:gap-4"
      >
        {/* Product Info - Left Side */}
        <div className="min-w-0 shrink">
          <div className="text-xs font-semibold text-gray-500">محصول</div>
          <div className="truncate text-base font-bold text-gray-900">
            {getProductLabel(row.product)}
          </div>
          <div className="truncate text-xs text-gray-400">{row.product}</div>
        </div>

        {/* Price Info, Badge, and Icon - Right Side */}
        <div className="flex min-w-0 shrink-0 items-center gap-2 sm:gap-3">
          {/* Best Price */}
          <div className="min-w-0 flex-1 text-right sm:shrink">
            <div className="text-xs text-gray-500">بهترین قیمت</div>
            <div className="break-words text-lg font-black text-gray-900">
              {formatNumber(bestPrice?.value)}
            </div>
            <div className="truncate text-xs text-gray-500">
              {bestPrice?.source
                ? `از ${getSourceLabel(bestPrice.source)}`
                : row.sources?.find((s) => s.is_best_price)
                ? `از ${getSourceLabel(row.sources.find((s) => s.is_best_price)?.source)}`
                : "-"}
            </div>
          </div>

          {/* Active Badge */}
          <span
            className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap ${
              isActive ? "bg-green-100 text-green-700" : "bg-rose-100 text-rose-700"
            }`}
          >
            {isActive ? "فعال" : "غیرفعال"}
          </span>

          {/* Expand/Collapse Icon */}
          <div className="shrink-0">
            {expanded ? (
              <ChevronUp className="h-5 w-5 text-gray-500" />
            ) : (
              <ChevronDown className="h-5 w-5 text-gray-500" />
            )}
          </div>
        </div>
      </button>

      {expanded && (
        <div className="border-t border-gray-100 bg-gray-50/60 p-4">
          {/* Best Price and Details Grid */}
          <div className="mb-3 grid gap-3 md:grid-cols-2 lg:grid-cols-[1.2fr_1fr]">
            {/* Best Price Box */}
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

            {/* Details Box */}
            <div className="rounded-xl border border-gray-200 bg-white p-4">
              <div className="text-xs font-semibold text-gray-600">جزئیات</div>
              <div className="mt-2 space-y-1 text-sm text-gray-700">
                <div className="break-words">
                  <span className="font-medium">کلید محصول:</span> {row.product}
                </div>
                <div className="break-words">
                  <span className="font-medium">آخرین زمان:</span> {formatTimestamp(lastUpdate)}
                </div>
                <div className="truncate">
                  <span className="font-medium">سورس انتخاب شده:</span>{" "}
                  {bestPrice?.source ? getSourceLabel(bestPrice.source) : "-"}
                </div>
              </div>
            </div>
          </div>

          {/* Site Prices Grid */}
          <div className="mb-2 text-xs font-bold text-gray-600">
            قیمت سایت‌ها{sitePrices.length ? ` (${sitePrices.length})` : ""}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {sitePrices.length > 0 ? (
              sitePrices.map((item) => (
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
                    {item.price !== null && item.price !== undefined
                      ? formatNumber(item.price)
                      : "-"}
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
      )}
    </div>
  );
}
