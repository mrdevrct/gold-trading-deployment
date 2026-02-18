"use server";

import { cookies } from "next/headers";
import { headers } from "next/headers";

import authApi from "@/lib/api/auth";
import {
  extractErrorMessage,
  type ApiClientError,
  type ApiErrorResponse,
} from "@/lib/api/client";
import { config } from "@/lib/config";
import type { User, VerifyOTPResponse } from "@/types/auth";

export interface VerifyOtpActionState {
  success: boolean;
  error?: string;
  redirectTo?: string;
  user?: User;
}

const ACCESS_TOKEN_MAX_AGE = 12 * 60 * 60; // 12h in seconds
const REFRESH_TOKEN_MAX_AGE = 7 * 24 * 60 * 60; // 7d in seconds
const CSRF_MAX_AGE = 12 * 60 * 60; // 12h in seconds
const phonePattern = /^09\d{9}$/;
const OTP_LENGTH = config.otp.length;
const COOKIE_SECURE_ENV = process.env.COOKIE_SECURE;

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

const shouldUseSecureCookies = async (): Promise<boolean> => {
  if (COOKIE_SECURE_ENV === "true") return true;
  if (COOKIE_SECURE_ENV === "false") return false;

  const headerStore = await headers();
  const forwardedProto = headerStore.get("x-forwarded-proto") || "";
  return forwardedProto.split(",")[0]?.trim()?.toLowerCase() === "https";
};

const persistSessionCookies = async (
  payload: VerifyOTPResponse,
  secureCookies: boolean
) => {
  const cookieStore = await cookies();

  if (payload.accessToken) {
    cookieStore.set(config.auth.accessTokenKey, payload.accessToken, {
      httpOnly: true,
      sameSite: "strict",
      secure: secureCookies,
      path: "/",
      maxAge: ACCESS_TOKEN_MAX_AGE,
    });
  }

  if (payload.refreshToken) {
    cookieStore.set(config.auth.refreshTokenKey, payload.refreshToken, {
      httpOnly: true,
      sameSite: "strict",
      secure: secureCookies,
      path: "/",
      maxAge: REFRESH_TOKEN_MAX_AGE,
    });
  }

  if (payload.csrfToken) {
    cookieStore.set(config.auth.csrfTokenKey, payload.csrfToken, {
      httpOnly: false,
      sameSite: "strict",
      secure: secureCookies,
      path: "/",
      maxAge: CSRF_MAX_AGE,
    });
  }
};

export async function verifyOtpAction(
  _prevState: VerifyOtpActionState,
  formData: FormData
): Promise<VerifyOtpActionState> {
  const rawPhone = String(formData.get("phone") || "");
  const normalizedPhone = normalizePhone(rawPhone);
  const code = String(formData.get("code") || "").replace(/\D/g, "");
  const purpose =
    (formData.get("purpose") as string) === "register" ? "register" : "login";
  const rawRedirect = formData.get("redirect");
  const redirectParam = sanitizeRedirect(
    typeof rawRedirect === "string" ? rawRedirect : null
  );

  if (!phonePattern.test(normalizedPhone)) {
    return {
      success: false,
      error: "شماره موبایل معتبر نیست",
    };
  }

  if (!code || code.length !== OTP_LENGTH) {
    return {
      success: false,
      error: `کد تایید باید ${OTP_LENGTH} رقم باشد`,
    };
  }

  try {
    const response = await authApi.verifyOTP({
      phone: normalizedPhone,
      code,
      purpose,
    });

    if (!response?.success || !response.data) {
      return {
        success: false,
        error: response?.message || "تایید کد ناموفق بود.",
      };
    }

    const secureCookies = await shouldUseSecureCookies();
    await persistSessionCookies(response.data, secureCookies);

    return {
      success: true,
      redirectTo: redirectParam || config.routes.dashboard,
      user: response.data.user,
    };
  } catch (error: unknown) {
    const message = extractErrorMessage(error as ApiClientError<ApiErrorResponse>);
    return {
      success: false,
      error: message,
    };
  }
}
