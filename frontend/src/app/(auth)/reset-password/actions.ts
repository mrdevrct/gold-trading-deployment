"use server";

import authApi from "@/lib/api/auth";
import type { ApiClientError, ApiErrorResponse } from "@/lib/api/client";

export interface ResetPasswordActionState {
  success: boolean;
  error?: string;
  redirectTo?: string;
  message?: string;
}

export async function resetPasswordAction(
  _prevState: ResetPasswordActionState,
  formData: FormData
): Promise<ResetPasswordActionState> {
  const token = String(formData.get("token") || "").trim();
  const code = String(formData.get("code") || "").trim().replace(/\D/g, "");
  const newPassword = String(formData.get("newPassword") || "");
  const confirmPassword = String(formData.get("confirmPassword") || "");

  const passwordPattern = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

  if (!token) {
    return {
      success: false,
      error: "توکن بازیابی موجود نیست. لطفاً از لینک ارسال‌شده استفاده کنید.",
    };
  }

  if (!code || code.length < 4) {
    return {
      success: false,
      error: "کد تایید را صحیح وارد کنید",
    };
  }

  if (!newPassword || newPassword.length < 8) {
    return {
      success: false,
      error: "رمز عبور باید حداقل ۸ کاراکتر باشد",
    };
  }

  if (!passwordPattern.test(newPassword)) {
    return {
      success: false,
      error: "رمز عبور باید شامل حروف کوچک، بزرگ و عدد باشد",
    };
  }

  if (newPassword !== confirmPassword) {
    return {
      success: false,
      error: "رمز عبور و تکرار آن یکسان نیست",
    };
  }

  try {
    const response = await authApi.resetPassword({
      token,
      code,
      newPassword,
    });

    if (!response?.success) {
      return {
        success: false,
        error: response?.message || "تغییر رمز عبور با خطا مواجه شد.",
      };
    }

    return {
      success: true,
      redirectTo: "/login",
      message: response.message || "رمز عبور با موفقیت تغییر کرد",
    };
  } catch (error: unknown) {
    const err = error as ApiClientError<ApiErrorResponse>;
    const message =
      err.response?.data?.message ||
      err.response?.data?.error ||
      "تغییر رمز عبور انجام نشد. دوباره تلاش کنید.";

    return {
      success: false,
      error: message,
    };
  }
}
