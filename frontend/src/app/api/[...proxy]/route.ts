import { NextRequest, NextResponse } from "next/server";

/**
 * API Proxy Route
 * این روت تمام درخواست‌های /api/* را به بک‌اند اصلی پروکسی می‌کند
 *
 * مزایا:
 * - جلوگیری از مشکلات CORS
 * - مخفی کردن آدرس بک‌اند از کلاینت
 * - امکان اضافه کردن لاگ و مانیتورینگ
 * - مدیریت متمرکز خطاها
 */

const DEFAULT_BACKEND_ORIGIN = "http://localhost:8081";
const RAW_BACKEND_URL =
  process.env.BACKEND_URL ||
  process.env.NEXT_PUBLIC_BACKEND_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  DEFAULT_BACKEND_ORIGIN;

const backendApiBaseUrl = (() => {
  const trimmed = String(RAW_BACKEND_URL).trim().replace(/\/+$/, "");
  if (!trimmed) return `${DEFAULT_BACKEND_ORIGIN}/api`;
  return trimmed.endsWith("/api") ? trimmed : `${trimmed}/api`;
})();

// متدهای مجاز
const ALLOWED_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];

const buildCorsHeaders = (origin: string | null) => {
  const headers: Record<string, string> = {
    Vary: "Origin",
    "Access-Control-Allow-Methods": ALLOWED_METHODS.join(", "),
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-CSRF-Token",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Max-Age": "86400",
  };

  // When credentials are allowed, `*` is invalid; reflect the Origin instead.
  if (origin) {
    headers["Access-Control-Allow-Origin"] = origin;
  }

  return headers;
};

// هدرهایی که نباید forward شوند
const EXCLUDED_REQUEST_HEADERS = [
  "host",
  "connection",
  "keep-alive",
  "transfer-encoding",
  "upgrade",
];

// هدرهایی که از response نباید برگردند
const EXCLUDED_RESPONSE_HEADERS = [
  "content-encoding",
  "content-length",
  "transfer-encoding",
  "connection",
];

async function handler(
  request: NextRequest,
  { params }: { params: Promise<{ proxy: string[] }> }
) {
  const resolvedParams = await params;

  // ساخت URL مقصد
  const path = resolvedParams.proxy?.join("/") || "";
  const searchParams = request.nextUrl.searchParams.toString();
  const targetUrl = `${backendApiBaseUrl}/${path}${
    searchParams ? `?${searchParams}` : ""
  }`;

  // بررسی متد
  if (!ALLOWED_METHODS.includes(request.method)) {
    return NextResponse.json(
      { success: false, message: "Method not allowed" },
      { status: 405 }
    );
  }

  // Handle CORS preflight
  if (request.method === "OPTIONS") {
    const origin = request.headers.get("origin");
    return new NextResponse(null, {
      status: 204,
      headers: buildCorsHeaders(origin),
    });
  }

  try {
    // آماده‌سازی هدرها
    const headers = new Headers();

    request.headers.forEach((value, key) => {
      if (!EXCLUDED_REQUEST_HEADERS.includes(key.toLowerCase())) {
        headers.set(key, value);
      }
    });

    // اضافه کردن هدرهای اضافی
    headers.set(
      "X-Forwarded-For",
      request.headers.get("x-forwarded-for")?.split(",")?.[0]?.trim() ||
        request.headers.get("x-real-ip") ||
        "unknown"
    );
    headers.set("X-Forwarded-Host", request.headers.get("host") || "");
    const forwardedProto =
      request.headers.get("x-forwarded-proto")?.split(",")?.[0]?.trim() ||
      request.nextUrl.protocol.replace(":", "");
    headers.set("X-Forwarded-Proto", forwardedProto || "http");

    // آماده‌سازی body
    let body: BodyInit | null = null;

    if (request.method !== "GET" && request.method !== "HEAD") {
      const contentType = request.headers.get("content-type");

      if (contentType?.includes("application/json")) {
        body = await request.text();
      } else if (contentType?.includes("multipart/form-data")) {
        body = await request.formData();
      } else if (contentType?.includes("application/x-www-form-urlencoded")) {
        body = await request.text();
      } else {
        body = await request.arrayBuffer();
      }
    }

    // ارسال درخواست به بک‌اند
    const response = await fetch(targetUrl, {
      method: request.method,
      headers,
      body,
      // برای ارسال کوکی‌ها
      credentials: "include",
    });

    // آماده‌سازی هدرهای response
    const responseHeaders = new Headers();

    const setCookieHeaders =
      typeof response.headers.getSetCookie === "function"
        ? response.headers.getSetCookie()
        : [];

    response.headers.forEach((value, key) => {
      const lowerKey = key.toLowerCase();
      if (lowerKey === "set-cookie") return;
      if (!EXCLUDED_RESPONSE_HEADERS.includes(lowerKey)) {
        responseHeaders.set(key, value);
      }
    });

    setCookieHeaders.forEach((cookieValue) => {
      responseHeaders.append("set-cookie", cookieValue);
    });

    // اضافه کردن CORS headers
    const origin = request.headers.get("origin");
    const corsHeaders = buildCorsHeaders(origin);
    Object.entries(corsHeaders).forEach(([key, value]) => {
      // Do not overwrite backend-provided CORS headers if any exist.
      if (!responseHeaders.has(key)) responseHeaders.set(key, value);
    });

    // خواندن response body
    const contentType = response.headers.get("content-type");
    let responseBody: BodyInit;

    if (contentType?.includes("application/json")) {
      responseBody = await response.text();
    } else if (contentType?.includes("text/")) {
      responseBody = await response.text();
    } else {
      responseBody = await response.arrayBuffer();
    }

    return new NextResponse(responseBody, {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders,
    });
  } catch (error) {
    console.error("Proxy error:", error);

    const origin = request.headers.get("origin");
    const corsHeaders = buildCorsHeaders(origin);

    // تشخیص نوع خطا
    if (error instanceof TypeError && error.message.includes("fetch")) {
      return NextResponse.json(
        {
          success: false,
          message: "خطا در برقراری ارتباط با سرور",
          error: "CONNECTION_ERROR",
        },
        { status: 503, headers: corsHeaders }
      );
    }

    return NextResponse.json(
      {
        success: false,
        message: "خطای داخلی سرور",
        error: "INTERNAL_ERROR",
      },
      { status: 500, headers: corsHeaders }
    );
  }
}

// Export برای تمام متدها
export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
export const OPTIONS = handler;

// تنظیمات runtime
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
