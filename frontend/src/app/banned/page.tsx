"use client";

import Link from "next/link";

export default function BannedPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-primary text-secondary px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-lg font-bold text-slate-900">دسترسی محدود شده است</h1>
        <p className="mt-2 text-sm text-slate-600">
          حساب شما مسدود شده یا اجازه دسترسی ندارید. اگر فکر می‌کنید اشتباه است با پشتیبانی تماس بگیرید.
        </p>
        <div className="mt-5 flex items-center gap-3">
          <Link
            href="/login"
            className="inline-flex items-center justify-center rounded-lg bg-yellow-500 px-4 py-2 text-sm font-semibold text-black hover:bg-yellow-600"
          >
            رفتن به صفحه ورود
          </Link>
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            صفحه اصلی
          </Link>
        </div>
      </div>
    </div>
  );
}

