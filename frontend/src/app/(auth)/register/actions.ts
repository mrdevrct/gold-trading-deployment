"use server";

import authApi from "@/lib/api/auth";
import {
  extractErrorMessage,
  type ApiClientError,
  type ApiErrorResponse,
} from "@/lib/api/client";
import { config } from "@/lib/config";

export interface RegisterActionState {
  success: boolean;
  error?: string;
  redirectTo?: string;
}

const phonePattern = /^09\d{9}$/;
const passwordPattern = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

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

export async function registerAction(
  _prevState: RegisterActionState,
  formData: FormData
): Promise<RegisterActionState> {
  const username = String(formData.get("username") || "").trim();
  const rawPhone = String(formData.get("phone") || "");
  const fullName = String(formData.get("full_name") || "").trim();
  const password = String(formData.get("password") || "");
  const confirmPassword = String(formData.get("confirmPassword") || "");
  const normalizedPhone = normalizePhone(rawPhone);
  const rawRedirect = formData.get("redirect");
  const redirectParam = sanitizeRedirect(
    typeof rawRedirect === "string" ? rawRedirect : null
  );

  if (!username || !fullName) {
    return {
      success: false,
      error: "نام کاربری و نام کامل الزامی است",
    };
  }

  if (!phonePattern.test(normalizedPhone)) {
    return {
      success: false,
      error: "شماره موبایل را به‌درستی وارد کنید (مثال: 09123456789)",
    };
  }

  if (!passwordPattern.test(password)) {
    return {
      success: false,
      error: "رمز عبور باید حداقل ۸ کاراکتر و شامل حروف کوچک، بزرگ و عدد باشد",
    };
  }

  if (password !== confirmPassword) {
    return {
      success: false,
      error: "رمز عبور و تکرار آن یکسان نیست",
    };
  }

  try {
    const response = await authApi.register({
      username,
      phone: normalizedPhone,
      password,
      full_name: fullName,
    });

    if (!response?.success) {
      return {
        success: false,
        error: response?.message || "ثبت‌نام ناموفق بود. دوباره تلاش کنید.",
      };
    }

    const params = new URLSearchParams({
      purpose: "register",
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
