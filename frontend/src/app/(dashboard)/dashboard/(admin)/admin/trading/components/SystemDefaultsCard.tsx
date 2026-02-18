"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import adminApi from "@/lib/api/admin";

type SettingsMap = Record<
  string,
  { value?: unknown; type?: string; description?: string }
>;

const toNumber = (value: unknown, fallback = 0): number => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export default function SystemDefaultsCard() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [systemFeePercent, setSystemFeePercent] = useState<number>(0);
  const [vipDiscountPercent, setVipDiscountPercent] = useState<number>(0);
  const [taxPercent, setTaxPercent] = useState<number>(0);
  const [defaultDailyLimit, setDefaultDailyLimit] = useState<number>(0);
  const [defaultTransactionLimit, setDefaultTransactionLimit] = useState<number>(0);

  const fetchSettings = useCallback(async () => {
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const res = await adminApi.getSettings();
      const data = (res?.data || {}) as SettingsMap;

      setSystemFeePercent(clamp(toNumber(data.system_fee?.value, 0) * 100, 0, 100));
      setVipDiscountPercent(clamp(toNumber(data.vip_discount?.value, 0) * 100, 0, 100));
      setTaxPercent(clamp(toNumber(data.tax_percent?.value, 0) * 100, 0, 100));
      setDefaultDailyLimit(Math.max(0, toNumber(data.default_daily_limit?.value, 0)));
      setDefaultTransactionLimit(
        Math.max(0, toNumber(data.default_transaction_limit?.value, 0))
      );
    } catch {
      setError("خطا در دریافت تنظیمات پیش‌فرض سیستم");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const canSubmit = useMemo(() => {
    if (saving || loading) return false;
    if (
      !Number.isFinite(systemFeePercent) ||
      !Number.isFinite(vipDiscountPercent) ||
      !Number.isFinite(taxPercent) ||
      !Number.isFinite(defaultDailyLimit) ||
      !Number.isFinite(defaultTransactionLimit)
    ) {
      return false;
    }
    return true;
  }, [
    saving,
    loading,
    systemFeePercent,
    vipDiscountPercent,
    taxPercent,
    defaultDailyLimit,
    defaultTransactionLimit,
  ]);

  const handleSave = useCallback(async () => {
    if (!canSubmit) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const payload = {
        system_fee: clamp(systemFeePercent, 0, 100) / 100,
        vip_discount: clamp(vipDiscountPercent, 0, 100) / 100,
        tax_percent: clamp(taxPercent, 0, 100) / 100,
        default_daily_limit: Math.max(0, defaultDailyLimit),
        default_transaction_limit: Math.max(0, defaultTransactionLimit),
      };

      const res = await adminApi.updateSettings(payload);
      if (!res?.success) {
        setError(res?.message || "ذخیره تنظیمات ناموفق بود");
        return;
      }
      setSuccess(res?.message || "تنظیمات ذخیره شد");
      await fetchSettings();
    } catch {
      setError("خطا در برقراری ارتباط با سرور");
    } finally {
      setSaving(false);
    }
  }, [
    canSubmit,
    systemFeePercent,
    vipDiscountPercent,
    taxPercent,
    defaultDailyLimit,
    defaultTransactionLimit,
    fetchSettings,
  ]);

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm md:col-span-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-gray-900">
            تنظیمات پیش‌فرض سیستم (کارمزد/سقف‌ها)
          </h3>
          <p className="text-sm text-gray-600">
            این مقادیر از `GET /api/admin/settings` خوانده و با `PUT /api/admin/settings`
            ذخیره می‌شوند.
          </p>
        </div>

        <button
          type="button"
          className="inline-flex items-center justify-center rounded-xl bg-yellow-400 px-4 py-2 text-sm font-bold text-black hover:bg-yellow-500 disabled:cursor-not-allowed disabled:opacity-60"
          onClick={handleSave}
          disabled={!canSubmit}
        >
          {saving ? "در حال ذخیره..." : "ذخیره"}
        </button>
      </div>

      {(error || success) && (
        <div
          className={`mt-4 rounded-xl border px-3 py-2 text-sm font-semibold ${
            error
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-green-200 bg-green-50 text-green-700"
          }`}
        >
          {error || success}
        </div>
      )}

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <label className="block text-sm font-semibold text-gray-700">
            کارمزد سیستم (٪)
          </label>
          <input
            type="number"
            inputMode="decimal"
            className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-yellow-400"
            value={systemFeePercent}
            onChange={(e) => setSystemFeePercent(toNumber(e.target.value, 0))}
            disabled={loading || saving}
            min={0}
            max={100}
            step={0.01}
          />
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-semibold text-gray-700">
            تخفیف پایه VIP (٪)
          </label>
          <input
            type="number"
            inputMode="decimal"
            className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-yellow-400"
            value={vipDiscountPercent}
            onChange={(e) => setVipDiscountPercent(toNumber(e.target.value, 0))}
            disabled={loading || saving}
            min={0}
            max={100}
            step={0.01}
          />
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-semibold text-gray-700">
            مالیات/کارمزد پایه (٪)
          </label>
          <input
            type="number"
            inputMode="decimal"
            className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-yellow-400"
            value={taxPercent}
            onChange={(e) => setTaxPercent(toNumber(e.target.value, 0))}
            disabled={loading || saving}
            min={0}
            max={100}
            step={0.01}
          />
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-semibold text-gray-700">
            سقف خرید روزانه پیش‌فرض (تومان)
          </label>
          <input
            type="number"
            inputMode="numeric"
            className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-yellow-400"
            value={defaultDailyLimit}
            onChange={(e) => setDefaultDailyLimit(Math.max(0, toNumber(e.target.value, 0)))}
            disabled={loading || saving}
            min={0}
            step={1000}
          />
        </div>

        <div className="space-y-2 md:col-span-2">
          <label className="block text-sm font-semibold text-gray-700">
            سقف مبلغ هر تراکنش پیش‌فرض (تومان)
          </label>
          <input
            type="number"
            inputMode="numeric"
            className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-yellow-400"
            value={defaultTransactionLimit}
            onChange={(e) =>
              setDefaultTransactionLimit(Math.max(0, toNumber(e.target.value, 0)))
            }
            disabled={loading || saving}
            min={0}
            step={1000}
          />
        </div>
      </div>

      {loading && (
        <div className="mt-4 text-sm text-gray-500">در حال دریافت تنظیمات...</div>
      )}
    </div>
  );
}

