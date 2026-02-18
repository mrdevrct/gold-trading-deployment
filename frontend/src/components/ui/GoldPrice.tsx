"use client";

import React, { useMemo, useState, useEffect } from "react";
import toast from "react-hot-toast";

import type { PriceQuote } from "@/data/prices";
import { ordersApi } from "@/lib/api/endpoints";
import { useAuthStore } from "@/store";
import {
  extractErrorMessage,
  type ApiClientError,
  type ApiErrorResponse,
} from "@/lib/api/client";

export interface GoldPriceItem {
  id: string;
  label: string;
  buy?: PriceQuote;
  sell?: PriceQuote;
}

interface GoldPriceProps {
  data: GoldPriceItem;
  globalTradingOpen: boolean;
}

interface ModalState {
  isOpen: boolean;
  type: "buy" | "sell" | null;
}

const COIN_PRODUCT_IDS = new Set([
  "full",
  "half",
  "quarter",
  "oldfull",
  "oldhalf",
  "oldquarter",
]);

const formatPriceInputValue = (value: string) => {
  if (!value) return "";
  const [intPart, decimalPart] = value.split(".");
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return decimalPart !== undefined ? `${formattedInt}.${decimalPart}` : formattedInt;
};

export default function GoldPrice({ data, globalTradingOpen }: GoldPriceProps) {
  const [modal, setModal] = useState<ModalState>({ isOpen: false, type: null });
  const [amount, setAmount] = useState<string>("");
  const [priceAmount, setPriceAmount] = useState<string>("");
  const [lastEditedField, setLastEditedField] = useState<"amount" | "price">("amount");
  const [submitting, setSubmitting] = useState(false);
  const userRole = useAuthStore((s) => s.user?.role);

  // Admins should see raw/base prices (no user fee/vip percent adjustments).
  const showFeeAdjustedPrices = userRole !== "admin" && userRole !== "super_admin";

  const buyAvailable = data.buy?.isAvailable === true;
  const sellAvailable = data.sell?.isAvailable === true;
  const buyTradingOk = globalTradingOpen !== false && data.buy?.tradingOpen !== false;
  const sellTradingOk = globalTradingOpen !== false && data.sell?.tradingOpen !== false;

  // لاگ قیمت و داده‌های هر طلا در کامپوننت
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_DEBUG_PRICES !== "true") return;
    console.log(`💰 GoldPrice Component - ${data.label} (${data.id}):`, {
      id: data.id,
      label: data.label,
      buyPrice: data.buy?.value ?? null,
      buyFinalPrice: data.buy?.finalPrice ?? null,
      buyBasePrice: data.buy?.basePrice ?? null,
      buyAvailable: data.buy?.isAvailable ?? false,
      buyTradingOpen: data.buy?.tradingOpen ?? false,
      buyTimestamp: data.buy?.timestamp ?? null,
      sellPrice: data.sell?.value ?? null,
      sellFinalPrice: data.sell?.finalPrice ?? null,
      sellBasePrice: data.sell?.basePrice ?? null,
      sellAvailable: data.sell?.isAvailable ?? false,
      sellTradingOpen: data.sell?.tradingOpen ?? false,
      sellTimestamp: data.sell?.timestamp ?? null,
      globalTradingOpen,
      fullBuyData: data.buy,
      fullSellData: data.sell,
    });
  }, [data, globalTradingOpen]);

  const isBuyDisabled = !(data.buy && buyAvailable && buyTradingOk);
  const isSellDisabled = !(data.sell && sellAvailable && sellTradingOk);
  const cardDisabled = isBuyDisabled && isSellDisabled;

  const activeQuote = modal.type === "buy" ? data.buy : data.sell;
  const isCoinProduct = COIN_PRODUCT_IDS.has(data.id);
  const showPriceInput = !isCoinProduct;

  const formatPrice = (price?: number | null) => {
    if (price === undefined || price === null || Number.isNaN(price) || price <= 0)
      return "نامشخص";
    return price.toLocaleString("fa-IR");
  };

  const openModal = (type: "buy" | "sell") => {
    if ((type === "buy" && isBuyDisabled) || (type === "sell" && isSellDisabled)) {
      return;
    }
    setModal({ isOpen: true, type });
    setAmount("");
    setPriceAmount("");
    setLastEditedField("amount");
  };

  const closeModal = () => {
    setModal({ isOpen: false, type: null });
    setAmount("");
    setPriceAmount("");
    setLastEditedField("amount");
  };

  const getBasePrice = () => {
    if (!activeQuote) return 0;
    const base = activeQuote.basePrice ?? activeQuote.value ?? 0;
    return base;
  };

  const getFeePercent = () => {
    if (!activeQuote) return 0;
    if (!showFeeAdjustedPrices) return 0;

    const userFee =
      typeof activeQuote.userFee === "string"
        ? parseFloat(activeQuote.userFee)
        : Number(activeQuote.userFee ?? 0);
    const vipDiscount =
      typeof activeQuote.vipDiscount === "string"
        ? parseFloat(activeQuote.vipDiscount)
        : Number(activeQuote.vipDiscount ?? 0);

    // userFee is the total fee (not added to systemFee)
    return (userFee - vipDiscount) * 100;
  };

  const getFee = () => {
    const feePercent = getFeePercent();
    return (getBasePrice() * feePercent) / 100;
  };

  const getUnitFinalPrice = () => {
    if (!showFeeAdjustedPrices) {
      return getBasePrice();
    }
    const explicit =
      activeQuote?.finalPrice ??
      (activeQuote as unknown as { final_price?: number })?.final_price;
    if (typeof explicit === "number") return explicit;
    const basePrice = getBasePrice();
    const fee = getFee();
    return basePrice + fee;
  };

  const getTotalPrice = () => {
    const qty = parseFloat(amount) || 0;
    return getUnitFinalPrice() * qty;
  };

  const getAmountFromPrice = () => {
    if (!showPriceInput) return 0;
    const enteredPrice = parseFloat(priceAmount) || 0;
    const unitPrice = getUnitFinalPrice();
    if (enteredPrice <= 0 || unitPrice <= 0) return 0;
    return enteredPrice / unitPrice;
  };

  const getDisplayPrice = (type: "buy" | "sell") => {
    const quote = type === "buy" ? data.buy : data.sell;
    if (!quote) return null;
    if (quote.isAvailable === false) return null;

    if (!showFeeAdjustedPrices) {
      const raw = quote.basePrice ?? quote.value ?? null;
      return typeof raw === "number" && raw > 0 ? raw : null;
    }
    const explicit =
      quote?.finalPrice ?? (quote as unknown as { final_price?: number })?.final_price;
    if (typeof explicit === "number" && explicit > 0) return explicit;
    const raw = quote.value ?? null;
    return typeof raw === "number" && raw > 0 ? raw : null;
  };

  const productType = useMemo(() => {
    if (!modal.type) return "";
    const side = modal.type === "buy" ? "buy" : "sell";
    return `${side}_${data.id}`;
  }, [data.id, modal.type]);

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    if (value === "" || /^\d*\.?\d*$/.test(value)) {
      setAmount(value);
      setLastEditedField("amount");
    }
  };

  const handlePriceAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value.replace(/,/g, "");
    if (rawValue === "" || /^\d*\.?\d*$/.test(rawValue)) {
      setPriceAmount(rawValue);
      setLastEditedField("price");
    }
  };

  const handleConfirm = async () => {
    const qtyFromAmount = parseFloat(amount) || 0;
    const qtyFromPrice = getAmountFromPrice();
    const shouldUsePriceInput =
      showPriceInput && lastEditedField === "price" && (parseFloat(priceAmount) || 0) > 0;
    const qty = shouldUsePriceInput ? qtyFromPrice : qtyFromAmount;

    if (!qty || qty <= 0) {
      toast.error("لطفاً مقدار معتبر وارد کنید");
      return;
    }

    if (!activeQuote || !activeQuote.isAvailable) {
      toast.error("قیمت در دسترس نیست");
      return;
    }

    if (!productType) {
      toast.error("نوع محصول نامعتبر است");
      return;
    }

    const snapshot = activeQuote.value ?? activeQuote.raw ?? 0;
    if (!snapshot || snapshot <= 0) {
      toast.error("قیمت معتبر موجود نیست");
      return;
    }

    setSubmitting(true);
    try {
      const res = await ordersApi.create({
        product_type: productType,
        amount: qty,
        price_snapshot: snapshot,
        website: activeQuote.source || "web",
        payment_reference: "offline",
      });

      if (res.success) {
        toast.success(res.message || "سفارش ثبت شد");
        closeModal();
      } else {
        toast.error(res.message || "ثبت سفارش ناموفق بود");
      }
    } catch (error) {
      const message = extractErrorMessage(error as ApiClientError<ApiErrorResponse>);
      toast.error(message || "ثبت سفارش با خطا مواجه شد");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div
        className={`bg-white backdrop-blur-sm rounded-3xl shadow-md border border-white/20 transition-all duration-300 ${
          cardDisabled ? "opacity-60 cursor-not-allowed" : "hover:-translate-y-1 hover:shadow-xl"
        }`}
        aria-disabled={cardDisabled}
      >
        <h3 className="text-black text-lg font-semibold rounded-full flex items-center justify-center bg-custom-blue w-full p-2 truncate px-4">
          {data.label}
        </h3>

        <div className="p-3 md:p-5">
          <div className="flex flex-col sm:flex-row gap-3 mt-4 justify-between">
            <button
              onClick={() => openModal("buy")}
              disabled={isBuyDisabled}
              className={`flex min-w-0 flex-1 items-center justify-between gap-2 sm:gap-4 rounded-full bg-green-500 text-white font-semibold py-2 px-3 sm:px-4 ${
                isBuyDisabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer hover:bg-green-600"
              }`}
            >
              <div className="text-sm opacity-90 shrink-0 leading-tight">خرید</div>
              <div className="font-bold bg-white/20 rounded-2xl px-2 py-1 min-w-0 max-w-[65%] text-right leading-tight truncate">
                {formatPrice(getDisplayPrice("buy"))}
              </div>
            </button>

            <button
              onClick={() => openModal("sell")}
              disabled={isSellDisabled}
              className={`flex min-w-0 flex-1 items-center justify-between gap-2 sm:gap-4 rounded-full bg-red-500 text-white font-semibold py-2 px-3 sm:px-4 ${
                isSellDisabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer hover:bg-red-700"
              }`}
            >
              <div className="text-sm opacity-90 shrink-0 leading-tight">فروش</div>
              <div className="font-bold bg-white/20 rounded-2xl px-2 py-1 min-w-0 max-w-[65%] text-right leading-tight truncate">
                {formatPrice(getDisplayPrice("sell"))}
              </div>
            </button>
          </div>
        </div>
      </div>

      {modal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={closeModal} />

          <div className="relative bg-white rounded-lg shadow-md border border-gray-200 w-full max-w-md p-4">
            <div className="flex min-w-0 items-center justify-between gap-3 mb-4">
              <h2 className="text-base font-semibold text-gray-800 truncate">
                {modal.type === "buy" ? "خرید" : "فروش"} {data.label}
              </h2>
              <button
                onClick={closeModal}
                className="shrink-0 text-gray-500 hover:text-gray-800 text-sm"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div className="flex min-w-0 flex-wrap justify-between items-center gap-2 border-t border-gray-100 pt-2 mt-1">
                <span className="text-gray-700 shrink-0">قیمت نهایی واحد:</span>
                <span className="text-gray-900 font-semibold break-words">
                  {formatPrice(getUnitFinalPrice())}{" "}
                  <span className="text-xs text-gray-500">تومان</span>
                </span>
              </div>

              <div className="space-y-1">
                <label className="block text-gray-600 text-xs">
                  مقدار (گرم / عدد):
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={amount}
                  onChange={handleAmountChange}
                  placeholder="مثلاً: 1.5"
                  className="w-full bg-white border border-gray-300 rounded-md px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-gray-700 focus:border-gray-700"
                  dir="ltr"
                />
              </div>

              {showPriceInput && (
                <div className="space-y-1">
                  <label className="block text-gray-600 text-xs">مبلغ (تومان):</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={formatPriceInputValue(priceAmount)}
                    onChange={handlePriceAmountChange}
                    placeholder="مثلاً: 10000000"
                    className="w-full bg-white border border-gray-300 rounded-md px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-gray-700 focus:border-gray-700"
                    dir="ltr"
                  />
                </div>
              )}

              {showPriceInput && priceAmount && parseFloat(priceAmount) > 0 && (
                <div className="flex min-w-0 flex-wrap justify-between items-center gap-2 bg-gray-50 rounded-md p-2 border border-gray-200">
                  <span className="text-gray-700 text-xs shrink-0">مقدار معادل:</span>
                  <span className="text-gray-900 font-semibold break-words">
                    {getAmountFromPrice().toLocaleString("fa-IR", {
                      minimumFractionDigits: 0,
                      maximumFractionDigits: 6,
                    })}{" "}
                    <span className="text-xs text-gray-500">گرم</span>
                  </span>
                </div>
              )}

              {(amount && parseFloat(amount) > 0) ||
              (showPriceInput && priceAmount && parseFloat(priceAmount) > 0) ? (
                <div className="flex min-w-0 flex-wrap justify-between items-center gap-2 bg-gray-50 rounded-md p-2 border border-gray-200">
                  <span className="text-gray-700 text-xs shrink-0">جمع کل (نهایی):</span>
                  <span className="text-gray-900 font-semibold break-words">
                    {formatPrice(
                      showPriceInput &&
                        lastEditedField === "price" &&
                        (parseFloat(priceAmount) || 0) > 0
                        ? parseFloat(priceAmount) || 0
                        : getTotalPrice()
                    )}{" "}
                    <span className="text-xs text-gray-500">تومان</span>
                  </span>
                </div>
              ) : null}

              <div className="flex flex-col sm:flex-row gap-2 pt-2">
                <button
                  onClick={closeModal}
                  className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 text-sm font-medium py-2 rounded-md border border-gray-300"
                >
                  انصراف
                </button>
                <button
                  onClick={handleConfirm}
                  disabled={
                    submitting ||
                    (showPriceInput
                      ? (parseFloat(amount) || 0) <= 0 && (parseFloat(priceAmount) || 0) <= 0
                      : (parseFloat(amount) || 0) <= 0)
                  }
                  className={`flex-1 text-sm font-medium py-2 rounded-md text-white truncate
                    ${
                      modal.type === "buy"
                        ? "bg-green-600 hover:bg-green-700"
                        : "bg-red-600 hover:bg-red-700"
                    }
                    ${
                      submitting ||
                      (showPriceInput
                        ? (parseFloat(amount) || 0) <= 0 && (parseFloat(priceAmount) || 0) <= 0
                        : (parseFloat(amount) || 0) <= 0)
                        ? "opacity-50 cursor-not-allowed"
                        : "cursor-pointer"
                    }`}
                >
                  {submitting
                    ? "در حال ثبت..."
                    : modal.type === "buy"
                    ? "تأیید خرید"
                    : "تأیید فروش"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
