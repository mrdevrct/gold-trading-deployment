"use client";

import { useMemo } from "react";
import { Loader2 } from "lucide-react";

import DataTable, { type TableColumn } from "@/components/shared/DataTable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type TradingFlag } from "@/lib/api/admin";
import { getProductLabel } from "@/lib/constants/products";

type TradingFlagsTableProps = {
  flags: TradingFlag[];
  flagSaving: Record<string, boolean>;
  reasonDrafts: Record<string, string>;
  onReasonChange: (productType: string, value: string) => void;
  onFlagUpdate: (productType: string, targetEnabled?: boolean) => void;
  refreshing: boolean;
  formatDateTime: (value?: string | null) => string;
};

const TradingFlagsTable = ({
  flags,
  flagSaving,
  reasonDrafts,
  onReasonChange,
  onFlagUpdate,
  refreshing,
  formatDateTime,
}: TradingFlagsTableProps) => {
  const columns: TableColumn<TradingFlag>[] = useMemo(
    () => [
      {
        key: "product_type",
        header: "محصول",
        render: (row) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <div
                className={`h-3 w-3 rounded-full ${
                  row.product_type.startsWith("buy")
                    ? "bg-emerald-400"
                    : "bg-indigo-400"
                }`}
              />
              <span className="font-semibold text-gray-900">
                {getProductLabel(row.product_type)}
              </span>
            </div>
            <span className="text-xs font-semibold text-gray-500">
              {row.product_type}
            </span>
          </div>
        ),
      },
      {
        key: "is_enabled",
        header: "وضعیت",
        align: "center",
        render: (row) => (
          <span
            className={`inline-flex items-center justify-center rounded-full px-3 py-1 text-xs font-bold shadow ${
              row.is_enabled
                ? "bg-green-100 text-green-800"
                : "bg-rose-100 text-rose-700"
            }`}
          >
            {row.is_enabled ? "فعال" : "متوقف"}
          </span>
        ),
      },
      {
        key: "updated_at",
        header: "آخرین تغییر",
        align: "center",
        render: (row) => (
          <div className="text-sm text-gray-700">
            <div className="font-semibold">
              {formatDateTime(row.updated_at || row.created_at)}
            </div>
            <div className="text-xs text-gray-500">
              {row.updated_by ? `توسط ادمین ${row.updated_by}` : "ادمین"}
            </div>
          </div>
        ),
      },
      {
        key: "reason",
        header: "دلیل/یادداشت",
        render: (row) => (
          <Input
            value={reasonDrafts[row.product_type] ?? row.reason ?? ""}
            onChange={(e) => onReasonChange(row.product_type, e.target.value)}
            placeholder="دلیل توقف یا توضیح (اختیاری)"
            className="h-10 text-sm"
          />
        ),
      },
      {
        key: "actions",
        header: "عملیات",
        align: "center",
        render: (row) => {
          const saving = flagSaving[row.product_type];
          const reasonChanged =
            (reasonDrafts[row.product_type] ?? row.reason ?? "") !==
            (row.reason ?? "");

          return (
            <div className="flex flex-col items-center gap-2">
              <Button
                size="sm"
                variant={row.is_enabled ? "secondary" : "default"}
                className="w-full rounded-lg px-3"
                disabled={saving}
                onClick={() => onFlagUpdate(row.product_type, !row.is_enabled)}
              >
                {saving ? (
                  <span className="flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    در حال ذخیره
                  </span>
                ) : row.is_enabled ? (
                  "غیرفعال کردن"
                ) : (
                  "فعال کردن"
                )}
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="w-full rounded-lg px-3"
                disabled={saving || !reasonChanged}
                onClick={() => onFlagUpdate(row.product_type, row.is_enabled)}
              >
                {saving ? (
                  <span className="flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    در حال ذخیره
                  </span>
                ) : (
                  "ثبت توضیح"
                )}
              </Button>
            </div>
          );
        },
      },
    ],
    [flagSaving, formatDateTime, onFlagUpdate, onReasonChange, reasonDrafts]
  );

  return (
    <DataTable
      columns={columns}
      data={flags}
      getRowKey={(row) => row.product_type}
      loading={refreshing}
      loadingText="در حال بارگذاری مجدد فلگ‌ها..."
      tableClassName="min-w-[1100px] w-full border border-gray-200"
      headerRowClassName="bg-gray-100"
      headerCellClassName="px-4 py-3 text-sm font-bold text-gray-900 border border-gray-200"
      bodyRowClassName="hover:bg-gray-50 transition-colors divide-y divide-gray-100"
      bodyCellClassName="px-4 py-3 text-sm text-gray-800 border border-gray-200 align-middle"
      emptyText="محصولی یافت نشد"
    />
  );
};

export default TradingFlagsTable;
