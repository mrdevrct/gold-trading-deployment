"use client";

import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import React, { useEffect, useState } from "react";
import { useFormState, useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  loginWithPhoneAction,
  type LoginWithPhoneActionState,
} from "./actions";

const initialState: LoginWithPhoneActionState = { success: false };

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="w-full" disabled={pending}>
      {pending ? "در حال ارسال کد..." : "دریافت کد تایید"}
    </Button>
  );
}

export default function LoginByPhonePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectParam = searchParams.get("redirect") || "";
  const [phone, setPhone] = useState("");
  const [state, formAction] = useFormState(
    loginWithPhoneAction,
    initialState
  );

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
          <h1 className="text-xl font-bold text-slate-900">ورود با شماره موبایل</h1>
          <p className="text-sm text-slate-600">
            کد تایید برای این شماره ارسال می‌شود.
          </p>
        </div>

        <form className="space-y-4" action={formAction}>
          <input type="hidden" name="redirect" value={redirectParam} />
          <div className="space-y-2">
            <label htmlFor="phone" className="block text-sm font-medium text-slate-600">
              شماره موبایل
            </label>
            <Input
              id="phone"
              name="phone"
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 11))}
              placeholder="مثلاً: 09123456789"
            />
          </div>

          {state?.error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
              {state.error}
            </div>
          )}

          <SubmitButton />
        </form>
      </div>
    </div>
  );
}
