"use client";

import { Eye, EyeOff } from "lucide-react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import React, { useEffect, useState } from "react";
import { useFormState, useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  resetPasswordAction,
  type ResetPasswordActionState,
} from "./actions";

const initialState: ResetPasswordActionState = { success: false };

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="w-full" disabled={pending}>
      {pending ? "در حال تغییر رمز..." : "تغییر رمز عبور"}
    </Button>
  );
}

export default function ResetPasswordPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [token, setToken] = useState(() => searchParams.get("token") || "");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const phoneHint = searchParams.get("phone");
  const [state, formAction] = useFormState(resetPasswordAction, initialState);

  useEffect(() => {
    if (state?.redirectTo) {
      router.push(state.redirectTo);
    }
  }, [state?.redirectTo, router]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-12 bg-white">
      <Image
        src="/images/logo.webp"
        width={120}
        height={120}
        alt="لوگوی پلتفرم"
        priority
        className="h-auto w-28 object-contain"
      />

      <div className="w-full max-w-sm mt-8 rounded-lg border border-slate-200 bg-white p-6">
        <div className="mb-6 space-y-1 text-center">
          <h1 className="text-xl font-bold text-slate-900">تغییر رمز عبور</h1>
          <p className="text-sm text-slate-600">
            {phoneHint
              ? `کد تایید به ${phoneHint} ارسال شده است. توکن و کد را وارد کنید.`
              : "کد تایید و رمز جدید را وارد کنید."}
          </p>
        </div>

        <form className="space-y-4" action={formAction}>
          <div className="space-y-2">
            <label htmlFor="token" className="block text-sm font-medium text-slate-600">
              توکن بازیابی
            </label>
            <Input
              id="token"
              name="token"
              value={token}
              onChange={(e) => setToken(e.target.value.trim())}
              placeholder="توکن ارسال شده را وارد کنید"
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="code" className="block text-sm font-medium text-slate-600">
              کد تایید
            </label>
            <Input
              id="code"
              name="code"
              inputMode="numeric"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="••••••"
              className="text-center tracking-[0.4em] text-lg font-semibold"
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="newPassword" className="block text-sm font-medium text-slate-600">
              رمز عبور جدید
            </label>
            <div className="relative">
              <Input
                id="newPassword"
                name="newPassword"
                type={showPassword ? "text" : "password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="رمز عبور جدید را وارد کنید"
                className="pl-11"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
                aria-label={showPassword ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"}
              >
                {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="confirmPassword" className="block text-sm font-medium text-slate-600">
              تکرار رمز عبور
            </label>
            <div className="relative">
              <Input
                id="confirmPassword"
                name="confirmPassword"
                type={showConfirmPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="رمز عبور را دوباره وارد کنید"
                className="pl-11"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
                aria-label={showConfirmPassword ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"}
              >
                {showConfirmPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
          </div>

          {state?.error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
              {state.error}
            </div>
          )}

          {state?.message && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
              {state.message}
            </div>
          )}

          <SubmitButton />
        </form>
      </div>
    </div>
  );
}
