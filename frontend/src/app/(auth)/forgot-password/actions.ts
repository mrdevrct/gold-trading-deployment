"use server";

import authApi from "@/lib/api/auth";
import type { ApiClientError, ApiErrorResponse } from "@/lib/api/client";

export interface ForgotPasswordActionState {
  success: boolean;
  error?: string;
  redirectTo?: string;
}

export async function forgotPasswordAction(
  _prevState: ForgotPasswordActionState,
  formData: FormData
): Promise<ForgotPasswordActionState> {
  const phone = String(formData.get("phone") || "").trim();
  const normalizedPhone = phone.replace(/\D/g, "");

  if (
    !normalizedPhone ||
    normalizedPhone.length !== 11 ||
    !normalizedPhone.startsWith("09")
  ) {
    return {
      success: false,
      error: "شماره موبایل را به‌درستی وارد کنید",
    };
  }

  try {
    const response = await authApi.forgotPassword({
      identifier: normalizedPhone,
    });

    if (!response?.success) {
      return {
        success: false,
        error: response?.message || "ارسال کد بازیابی با خطا مواجه شد.",
      };
    }

    const params = new URLSearchParams({ phone: normalizedPhone });
    const token = response.data?.resetToken;
    if (token) {
      params.set("token", token);
    }

    return {
      success: true,
      redirectTo: `/reset-password?${params.toString()}`,
    };
  } catch (error: unknown) {
    const err = error as ApiClientError<ApiErrorResponse>;
    const message =
      err.response?.data?.message ||
      err.response?.data?.error ||
      "امکان ارسال کد بازیابی وجود ندارد. دوباره تلاش کنید.";

    return {
      success: false,
      error: message,
    };
  }
}
