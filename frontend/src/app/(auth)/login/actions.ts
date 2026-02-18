"use server";

import authApi from "@/lib/api/auth";
import {
  extractErrorMessage,
  type ApiClientError,
  type ApiErrorResponse,
} from "@/lib/api/client";
import { config } from "@/lib/config";

export interface LoginActionState {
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

export async function loginAction(
  _prevState: LoginActionState,
  formData: FormData
): Promise<LoginActionState> {
  const username = String(formData.get("username") || "").trim();
  const password = String(formData.get("password") || "");
  const rawRedirect = formData.get("redirect");
  const redirectParam = sanitizeRedirect(
    typeof rawRedirect === "string" ? rawRedirect : null
  );

  if (!username || !password) {
    return {
      success: false,
      error: "نام کاربری و رمز عبور الزامی است",
    };
  }

  try {
    const response = await authApi.login({ username, password });

    if (!response?.success) {
      return {
        success: false,
        error: response?.message || "ورود ناموفق بود. دوباره تلاش کنید.",
      };
    }

    const normalizedInputPhone = normalizePhone(username);
    const responsePhone = response.data?.phone || "";
    const phone = phonePattern.test(responsePhone)
      ? responsePhone
      : phonePattern.test(normalizedInputPhone)
        ? normalizedInputPhone
        : "";

    if (!phone) {
      return {
        success: false,
        error: "شماره موبایل حساب کاربری یافت نشد",
      };
    }

    const params = new URLSearchParams({
      purpose: "login",
      phone,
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
