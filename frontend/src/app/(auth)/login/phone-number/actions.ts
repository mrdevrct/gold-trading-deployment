"use server";

import authApi from "@/lib/api/auth";
import {
  extractErrorMessage,
  type ApiClientError,
  type ApiErrorResponse,
} from "@/lib/api/client";
import { config } from "@/lib/config";

export interface LoginWithPhoneActionState {
  success: boolean;
  error?: string;
  redirectTo?: string;
}

const phonePattern = /^09\d{9}$/;

const normalizePhone = (value: string): string => value.replace(/\D/g, "");

const sanitizeRedirect = (value?: string | null): string => {
  if (!value) return "";

  try {
    const decoded = decodeURIComponent(String(value));
    if (!decoded.startsWith("/")) return "";
    if (decoded.startsWith("//")) return "";
    if (/^https?:\/\//i.test(decoded)) return "";
    return decoded;
  } catch {
    return "";
  }
};

export async function loginWithPhoneAction(
  _prevState: LoginWithPhoneActionState,
  formData: FormData
): Promise<LoginWithPhoneActionState> {
  const rawPhone = String(formData.get("phone") || "");
  const normalizedPhone = normalizePhone(rawPhone);
  const rawRedirect = formData.get("redirect");
  const redirectParam = sanitizeRedirect(
    typeof rawRedirect === "string" ? rawRedirect : null
  );

  if (!phonePattern.test(normalizedPhone)) {
    return {
      success: false,
      error: "شماره موبایل را به‌درستی وارد کنید",
    };
  }

  try {
    const response = await authApi.loginWithPhone({ phone: normalizedPhone });

    if (!response?.success) {
      return {
        success: false,
        error: response?.message || "ارسال کد تایید با خطا مواجه شد.",
      };
    }

    const params = new URLSearchParams({
      purpose: "login",
      phone: normalizedPhone,
    });

    if (redirectParam) {
      params.set("redirect", redirectParam);
    }

    return {
      success: true,
      redirectTo: `${config.routes.verifyOtp}?${params.toString()}`,
    };
  } catch (error: unknown) {
    const message = extractErrorMessage(error as ApiClientError<ApiErrorResponse>);
    return {
      success: false,
      error: message,
    };
  }
}
