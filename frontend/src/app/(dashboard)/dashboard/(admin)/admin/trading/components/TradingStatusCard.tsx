"use client";

import { Loader2, Power, RefreshCw, ShieldBan, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type TradingStatus } from "@/lib/api/admin";

type TradingStatusCardProps = {
  status: TradingStatus;
  refreshing: boolean;
  savingStatus: boolean;
  nextOpenAtInput: string;
  onNextOpenAtChange: (value: string) => void;
  onToggleStatus: (isOpen: boolean) => void;
  onRefresh: () => void;
  formatDateTime: (value?: string | null) => string;
};

const TradingStatusCard = ({
  status,
  refreshing,
  savingStatus,
  nextOpenAtInput,
  onNextOpenAtChange,
  onToggleStatus,
  onRefresh,
  formatDateTime,
}: TradingStatusCardProps) => {
  return (
    <div className="col-span-2 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-gray-500">
            وضعیت سراسری معاملات
          </p>
          <div className="mt-2 flex items-center gap-2">
            <div
              className={`flex items-center gap-2 rounded-full px-3 py-1 text-sm font-bold shadow ${
                status.isOpen
                  ? "bg-green-100 text-green-700"
                  : "bg-rose-100 text-rose-700"
              }`}
            >
              {status.isOpen ? (
                <ShieldCheck className="h-4 w-4" />
              ) : (
                <ShieldBan className="h-4 w-4" />
              )}
              {status.isOpen ? "باز" : "بسته"}
            </div>
            {refreshing && (
              <Loader2 className="h-4 w-4 animate-spin text-gray-500" />
            )}
          </div>
          <p className="mt-3 text-sm text-gray-600">
            آخرین تغییر: {formatDateTime(status.changedAt)}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            بازگشت بعدی:{" "}
            {status.nextOpenAt ? formatDateTime(status.nextOpenAt) : "تعریف نشده"}
          </p>
        </div>
        <div className="flex items-center justify-center rounded-xl bg-gradient-to-r from-yellow-100 to-yellow-50 p-3 text-yellow-700">
          <Power className="h-6 w-6" />
        </div>
      </div>

      <div className="mt-5 grid gap-3 md:grid-cols-3">
        <div className="md:col-span-2">
          <label className="mb-2 block text-sm font-semibold text-gray-700">
            زمان بازگشایی بعدی (در صورت بستن بازار)
          </label>
          <Input
            type="datetime-local"
            value={nextOpenAtInput}
            onChange={(e) => onNextOpenAtChange(e.target.value)}
            className="h-11"
          />
        </div>
        <div className="flex items-end gap-2">
          <Button
            className="flex-1 rounded-lg"
            variant="secondary"
            disabled={savingStatus}
            onClick={() => onToggleStatus(!status.isOpen)}
          >
            {savingStatus ? (
              <span className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                در حال ذخیره
              </span>
            ) : status.isOpen ? (
              "بستن بازار"
            ) : (
              "باز کردن بازار"
            )}
          </Button>
          <Button
            variant="outline"
            className="rounded-lg"
            onClick={onRefresh}
            disabled={refreshing}
          >
            <RefreshCw
              className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
            />
          </Button>
        </div>
      </div>
    </div>
  );
};

export default TradingStatusCard;
