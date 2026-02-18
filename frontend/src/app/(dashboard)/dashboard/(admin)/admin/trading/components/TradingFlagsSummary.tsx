"use client";

import { AlertTriangle, CheckCircle2, Clock3 } from "lucide-react";

type TradingFlagsSummaryProps = {
  total: number;
  enabled: number;
};

const TradingFlagsSummary = ({ total, enabled }: TradingFlagsSummaryProps) => {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
          <Clock3 className="h-6 w-6" />
        </div>
        <div>
          <p className="text-xs font-semibold text-gray-500">خلاصه فلگ‌ها</p>
          <p className="text-lg font-extrabold text-gray-900">{total} محصول</p>
        </div>
      </div>
      <div className="mt-4 space-y-3 text-sm">
        <div className="flex items-center justify-between rounded-lg bg-green-50 px-3 py-2 text-green-700">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="h-4 w-4" />
            فعال
          </div>
          <span className="font-bold">{enabled}</span>
        </div>
        <div className="flex items-center justify-between rounded-lg bg-rose-50 px-3 py-2 text-rose-700">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4" />
            متوقف
          </div>
          <span className="font-bold">{total - enabled}</span>
        </div>
      </div>
    </div>
  );
};

export default TradingFlagsSummary;
