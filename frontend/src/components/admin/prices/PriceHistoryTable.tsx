import { formatNumber, formatTimestamp, getSourceLabel } from "./priceHelpers";
import type { PriceHistoryEntry } from "@/lib/api/admin";

interface PriceHistoryTableProps {
  data: PriceHistoryEntry[];
}

export function PriceHistoryTable({ data }: PriceHistoryTableProps) {
  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <div className="border-b border-gray-100 px-4 py-3 text-sm font-bold text-gray-800">
        جدول رکوردهای ذخیره‌شده
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] border-separate border-spacing-0">
          <thead className="bg-gray-50/80">
            <tr>
              <th className="border-b border-gray-200 px-3 py-2 text-xs font-semibold text-gray-600 text-right">
                زمان
              </th>
              <th className="border-b border-gray-200 px-3 py-2 text-xs font-semibold text-gray-600 text-right">
                منبع
              </th>
              <th className="border-b border-gray-200 px-3 py-2 text-xs font-semibold text-gray-600 text-right">
                مقدار
              </th>
              <th className="border-b border-gray-200 px-3 py-2 text-xs font-semibold text-gray-600 text-right">
                بهترین؟
              </th>
              <th className="border-b border-gray-200 px-3 py-2 text-xs font-semibold text-gray-600 text-right">
                ID
              </th>
            </tr>
          </thead>
          <tbody>
            {data.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-4 py-4 text-center text-sm text-gray-500"
                >
                  دیتایی یافت نشد.
                </td>
              </tr>
            ) : (
              data.map((row) => (
                <tr
                  key={`${row.id}-${row.scraped_at}`}
                  className="border-b border-gray-100 hover:bg-amber-50/40"
                >
                  <td className="px-3 py-2 text-sm text-gray-800">
                    {formatTimestamp(row.scraped_at)}
                  </td>
                  <td className="px-3 py-2 text-sm font-semibold text-gray-900">
                    {getSourceLabel(row.source)}
                  </td>
                  <td className="px-3 py-2 text-sm font-bold text-gray-900">
                    {formatNumber(row.value)}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-1 font-bold ${
                        row.is_best_price
                          ? "bg-green-100 text-green-700"
                          : "bg-gray-100 text-gray-600"
                      }`}
                    >
                      {row.is_best_price ? "بله" : "خیر"}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-xs text-gray-500">{row.id}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
