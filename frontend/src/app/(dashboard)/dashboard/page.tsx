"use client";

import React, { useMemo } from "react";

import GoldPrice from "@/components/ui/GoldPrice";
import type { GoldPriceItem } from "@/components/ui/GoldPrice";
import type { PriceResponse } from "@/data/prices";
import useDashboardPrices from "@/hooks/useDashboardPrices";

const buildGoldPriceCards = (priceData: PriceResponse): GoldPriceItem[] =>
  priceData.map((item) => ({
    id: item.key,
    label: item.title_fa || item.title_en || item.key,
    buy: item.buy,
    sell: item.sell,
  }));

export default function DashboardPage() {
  const { prices, loading, error, wsStatus, globalTradingOpen, fetchPrices } =
    useDashboardPrices();

  const priceCards = useMemo(() => buildGoldPriceCards(prices), [prices]);

  return (
    <div className="pb-8">
      <div className="container mx-auto px-4 pt-6">
        <div className="flex items-center justify-between mb-4">
          <div className="text-sm text-slate-600">
            {loading ? "در حال به‌روزرسانی قیمت‌ها..." : "آخرین قیمت‌های بازار"}
            {error ? ` - ${error}` : ""}
            {wsStatus !== "connected" && (
              <span className="ml-2 text-xs text-amber-700">WS: {wsStatus}</span>
            )}
          </div>
          <button
            type="button"
            onClick={fetchPrices}
            className="text-sm text-yellow-700 hover:text-yellow-800 underline-offset-4 hover:underline"
            disabled={loading}
          >
            بروزرسانی دستی
          </button>
        </div>
        {globalTradingOpen === false && (
          <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            معاملات به صورت سراسری موقتاً بسته است.
          </div>
        )}
        <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-4">
          {priceCards.map((data) => (
            <GoldPrice key={data.id} data={data} globalTradingOpen={globalTradingOpen} />
          ))}
        </div>
      </div>
    </div>
  );
}
