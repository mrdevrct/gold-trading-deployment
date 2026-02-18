"use client";

import { Eye, EyeOff } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import React, { useEffect, useState } from "react";
import { useFormState, useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { registerAction, type RegisterActionState } from "./actions";

const initialState: RegisterActionState = { success: false };

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="w-full" disabled={pending}>
      {pending ? "در حال ثبت‌نام..." : "ثبت نام"}
    </Button>
  );
}

export default function RegisterPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [state, formAction] = useFormState(registerAction, initialState);
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectParam = searchParams.get("redirect") || "";
  const loginHref = redirectParam
    ? `/login?redirect=${encodeURIComponent(redirectParam)}`
    : "/login";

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

      <div className="w-full max-w-md mt-8 rounded-lg border border-slate-200 bg-white p-6">
        <form className="space-y-5" action={formAction}>
          <input type="hidden" name="redirect" value={redirectParam} />
          <div className="space-y-2">
            <label
              htmlFor="username"
              className="block text-sm font-medium text-slate-600"
            >
              نام کاربری
            </label>
            <Input
              id="username"
              name="username"
              placeholder="نام کاربری خود را وارد کنید"
              required
              autoComplete="username"
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor="phone"
              className="block text-sm font-medium text-slate-600"
            >
              شماره تماس
            </label>
            <Input
              id="phone"
              name="phone"
              type="tel"
              placeholder="مثلاً: 09121234567"
              inputMode="tel"
              pattern="[0-9]*"
              required
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor="full_name"
              className="block text-sm font-medium text-slate-600"
            >
              نام و نام خانوادگی
            </label>
            <Input
              id="full_name"
              name="full_name"
              placeholder="نام کامل خود را وارد کنید"
              required
              autoComplete="name"
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor="password"
              className="block text-sm font-medium text-slate-600"
            >
              رمز عبور
            </label>
            <div className="relative">
              <Input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                placeholder="رمز عبور خود را وارد کنید"
                className="pl-11"
                required
                autoComplete="new-password"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
                aria-label={
                  showPassword ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"
                }
              >
                {showPassword ? (
                  <EyeOff className="h-5 w-5" />
                ) : (
                  <Eye className="h-5 w-5" />
                )}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="confirmPassword"
              className="block text-sm font-medium text-slate-600"
            >
              تکرار رمز عبور
            </label>
            <div className="relative">
              <Input
                id="confirmPassword"
                name="confirmPassword"
                type={showConfirmPassword ? "text" : "password"}
                placeholder="رمز عبور را دوباره وارد کنید"
                className="pl-11"
                required
                autoComplete="new-password"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
                aria-label={
                  showConfirmPassword ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"
                }
              >
                {showConfirmPassword ? (
                  <EyeOff className="h-5 w-5" />
                ) : (
                  <Eye className="h-5 w-5" />
                )}
              </button>
            </div>
          </div>

          {state?.error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
              {state.error}
            </div>
          )}

          <div className="space-y-3">
            <SubmitButton />
            <div className="text-center text-sm text-slate-600">
              قبلاً حساب دارید؟{" "}
              <Link
                href={loginHref}
                className="font-semibold text-yellow-600 hover:text-slate-800"
              >
                ورود
              </Link>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
