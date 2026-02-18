import { NextRequest, NextResponse } from "next/server";

import { config } from "@/lib/config";

const isProduction = process.env.NODE_ENV === "production";

function sanitizeRedirect(value?: string | null): string {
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
}

function getRequestOrigin(request: NextRequest): string {
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")?.[0]
    ?.trim();
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")?.[0]
    ?.trim();

  if (forwardedHost) {
    return `${forwardedProto || "https"}://${forwardedHost}`;
  }

  return request.nextUrl.origin;
}

function appendSetCookieHeaders(target: NextResponse, source: Response): boolean {
  const sourceHeaders = source.headers as unknown as { getSetCookie?: () => string[] };
  const setCookies =
    typeof sourceHeaders.getSetCookie === "function" ? sourceHeaders.getSetCookie() : [];

  if (setCookies.length > 0) {
    setCookies.forEach((cookie) => target.headers.append("set-cookie", cookie));
    return true;
  }

  const fallback = source.headers.get("set-cookie");
  if (fallback) {
    target.headers.append("set-cookie", fallback);
    return true;
  }

  return false;
}

function clearAuthCookies(response: NextResponse) {
  response.cookies.set(config.auth.accessTokenKey, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: isProduction,
    path: "/",
    expires: new Date(0),
  });
  response.cookies.set(config.auth.refreshTokenKey, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: isProduction,
    path: "/",
    expires: new Date(0),
  });
  response.cookies.set(config.auth.csrfTokenKey, "", {
    httpOnly: false,
    sameSite: "strict",
    secure: isProduction,
    path: "/",
    expires: new Date(0),
  });
}

async function callBackendLogout(request: NextRequest) {
  const cookieHeader = request.headers.get("cookie") || "";
  const csrfToken = request.cookies.get(config.auth.csrfTokenKey)?.value;

  try {
    // Call the local Next.js API proxy to preserve cookies/session behavior.
    const origin = getRequestOrigin(request);
    const url = new URL("/api/auth/logout", origin);
    return await fetch(url, {
      method: "POST",
      headers: {
        ...(cookieHeader ? { cookie: cookieHeader } : {}),
        ...(csrfToken ? { "X-CSRF-Token": decodeURIComponent(csrfToken) } : {}),
      },
      cache: "no-store",
    });
  } catch (error) {
    console.error("Logout proxy error:", error);
    return null;
  }
}

async function logout(request: NextRequest) {
  const backendResponse = await callBackendLogout(request);

  const origin = getRequestOrigin(request);
  const redirectParam = sanitizeRedirect(request.nextUrl.searchParams.get("redirect"));
  const redirectUrl = new URL(redirectParam || config.routes.login, origin);
  const response = NextResponse.redirect(redirectUrl, { status: 303 });

  if (backendResponse) {
    appendSetCookieHeaders(response, backendResponse);
  }

  // Always clear auth cookies defensively to avoid partial Set-Cookie forwarding issues.
  clearAuthCookies(response);

  return response;
}

export const GET = logout;
export const POST = logout;
