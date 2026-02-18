"use client";

import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import React, { useEffect, useMemo, useActionState } from "react";
import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuthStore } from "@/store";
import { verifyOtpAction, type VerifyOtpActionState } from "./actions";

const OTP_LENGTH = 6;
const initialState: VerifyOtpActionState = { success: false };

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="w-full" disabled={pending}>
      {pending ? "در حال تایید..." : label}
    </Button>
  );
}

export default function VerifyOtpPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [state, formAction] = useActionState(verifyOtpAction, initialState);
  const setUser = useAuthStore((s) => s.setUser);

  const purpose = searchParams.get("purpose") || "login";
  const phone = searchParams.get("phone") || "---- ---- ----";
  const redirect = searchParams.get("redirect") || "";

  const pageTitle = useMemo(
    () => (purpose === "register" ? "تایید ثبت‌نام" : "تایید ورود"),
    [purpose]
  );

  const buttonLabel = purpose === "register" ? "تایید و ادامه" : "تایید و ورود";

  useEffect(() => {
    if (state?.redirectTo) {
      router.push(state.redirectTo);
    }
  }, [state?.redirectTo, router]);

  useEffect(() => {
    if (state?.user) {
      setUser(state.user);
    }
  }, [setUser, state?.user]);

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
          <h1 className="text-xl font-bold text-slate-900">{pageTitle}</h1>
          <p className="text-sm text-slate-600">
            کد تایید به شماره {phone} ارسال شد. لطفاً کد {OTP_LENGTH} رقمی را
            وارد کنید.
          </p>
        </div>

        <form className="space-y-4" action={formAction}>
          <input type="hidden" name="purpose" value={purpose} />
          <input type="hidden" name="phone" value={phone} />
          <input type="hidden" name="redirect" value={redirect} />

          <div className="space-y-2">
            <label
              htmlFor="code"
              className="block text-sm font-medium text-slate-600"
            >
              کد تایید
            </label>
            <Input
              id="code"
              name="code"
              inputMode="numeric"
              maxLength={OTP_LENGTH}
              pattern="[0-9]*"
              className="text-center tracking-[0.4em] text-lg font-semibold"
              placeholder="••••••"
              required
            />
          </div>

          {state?.error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
              {state.error}
            </div>
          )}

          <SubmitButton label={buttonLabel} />
        </form>

        <div className="mt-4 text-center text-sm text-slate-600">
          شماره اشتباه است؟{" "}
          <button
            type="button"
            onClick={() =>
              router.push(
                purpose === "register"
                  ? redirect
                    ? `/register?redirect=${encodeURIComponent(redirect)}`
                    : "/register"
                  : redirect
                    ? `/login/phone-number?redirect=${encodeURIComponent(redirect)}`
                    : "/login/phone-number"
              )
            }
            className="font-semibold text-yellow-600 hover:text-slate-800"
          >
            اصلاح شماره
          </button>
        </div>
      </div>
    </div>
  );
}
