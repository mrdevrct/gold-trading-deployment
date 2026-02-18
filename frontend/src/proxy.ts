import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Public routes that do not require auth
const publicPaths = [
  "/",
  "/login",
  "/register",
  "/verify-otp",
  "/forgot-password",
  "/reset-password",
  "/banned",
];

// Admin routes (app pages start with /dashboard/admin)
const adminPaths = ["/dashboard/admin"];

// Auth pages that should be hidden from authenticated users
const authPaths = [
  "/login",
  "/register",
  "/verify-otp",
  "/forgot-password",
  "/reset-password",
];

export default function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const accessToken = request.cookies.get("access_token")?.value;
  const refreshToken = request.cookies.get("refresh_token")?.value;
  const userRoleCookie = request.cookies.get("user_role")?.value;
  const roleFromToken = (() => {
    if (!accessToken) return null;
    const parts = accessToken.split(".");
    if (parts.length !== 3) return null;
    try {
      const payload = JSON.parse(
        Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString()
      ) as { role?: string };
      return payload.role || null;
    } catch {
      return null;
    }
  })();

  // Prefer server-synced role cookie to avoid stale JWT-role redirects
  // right after an admin updates user role.
  const effectiveRole = userRoleCookie || roleFromToken || null;
  const isAuthenticated = Boolean(accessToken || refreshToken);
  const isAdmin = effectiveRole === "admin" || effectiveRole === "super_admin";

  // Skip public and Next API routes
  const isPublicPath =
    publicPaths.some((path) => pathname === path) ||
    pathname.startsWith("/api/");

  // صفحه اصلی: اگر لاگین هست برو داشبورد، اگر نیست برو لاگین
  if (pathname === "/") {
    return NextResponse.redirect(
      new URL(isAuthenticated ? "/dashboard" : "/login", request.url)
    );
  }

  if (isAuthenticated && authPaths.some((path) => pathname.startsWith(path))) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  if (adminPaths.some((path) => pathname.startsWith(path))) {
    if (!isAuthenticated) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("redirect", `${pathname}${search}`);
      return NextResponse.redirect(loginUrl);
    }
    if (!isAdmin) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }
  }

  if (
    !isAuthenticated &&
    !isPublicPath &&
    (pathname.startsWith("/dashboard") ||
      pathname.startsWith("/orders") ||
      pathname.startsWith("/profile") ||
      pathname.startsWith("/notifications"))
  ) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  const response = NextResponse.next();

  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|images|fonts).*)",
  ],
};
