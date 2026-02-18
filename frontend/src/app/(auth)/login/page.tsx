"use client";

import { Eye, EyeOff } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useActionState } from "react";
import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuthStore } from "@/store";

import { loginAction, type LoginActionState } from "./actions";

const initialState: LoginActionState = { success: false };

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="w-full" disabled={pending}>
      {pending ? "در حال ورود..." : "ورود"}
    </Button>
  );
}

export default function LoginPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [state, formAction] = useActionState(loginAction, initialState);
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectParam = searchParams.get("redirect") || "";
  const registerHref = redirectParam
    ? `/register?redirect=${encodeURIComponent(redirectParam)}`
    : "/register";
  const phoneLoginHref = redirectParam
    ? `/login/phone-number?redirect=${encodeURIComponent(redirectParam)}`
    : "/login/phone-number";
  const resetAuth = useAuthStore((s) => s.reset);

  useEffect(() => {
    if (state?.redirectTo) {
      resetAuth();
      router.push(state.redirectTo);
    }
  }, [state?.redirectTo, router, resetAuth]);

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
            <div className="flex items-center justify-between">
              <label
                htmlFor="password"
                className="block text-sm font-medium text-slate-600"
              >
                رمز عبور
              </label>
              <Link
                href="/forgot-password"
                className="text-xs font-semibold text-yellow-600 hover:text-slate-800"
              >
                فراموشی رمز عبور؟
              </Link>
            </div>
            <div className="relative">
              <Input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                placeholder="رمز عبور خود را وارد کنید"
                className="pl-11"
                required
                autoComplete="current-password"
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

          {state?.error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
              {state.error}
            </div>
          )}

          <div className="space-y-3">
            <SubmitButton />
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => router.push(phoneLoginHref)}
            >
              ورود با شماره موبایل
            </Button>
            <div className="text-center text-sm text-slate-600">
              حساب ندارید؟{" "}
              <Link
                href={registerHref}
                className="font-semibold text-yellow-600 hover:text-slate-800"
              >
                ثبت نام
              </Link>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
