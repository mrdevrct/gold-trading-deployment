import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { config } from "@/lib/config";

type ApiEnvelope<T> = {
  success?: boolean;
  data?: T;
  message?: string;
};

function isAccountBannedMessage(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const message = value.trim().toLowerCase();
  return (
    message.includes("این حساب بن شده است") ||
    message.includes("account banned") ||
    message.includes("بن شده")
  );
}

async function getRequestOrigin(): Promise<string> {
  const headerStore = await headers();
  const forwardedProto = headerStore
    .get("x-forwarded-proto")
    ?.split(",")?.[0]
    ?.trim();
  const forwardedHost = headerStore
    .get("x-forwarded-host")
    ?.split(",")?.[0]
    ?.trim();
  const host = forwardedHost || headerStore.get("host")?.trim();

  if (host) {
    const proto =
      forwardedProto || (process.env.NODE_ENV === "development" ? "http" : "https");
    return `${proto}://${host}`;
  }

  return (
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.NODE_ENV === "production" ? "https://faghihigold.ir" : "http://localhost:3000")
  );
}

export default async function HomePage() {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(config.auth.accessTokenKey)?.value;
  const refreshToken = cookieStore.get(config.auth.refreshTokenKey)?.value;

  if (!accessToken && !refreshToken) {
    redirect(config.routes.login);
  }

  const headerStore = await headers();
  const cookieHeader = headerStore.get("cookie") || "";
  const origin = await getRequestOrigin();

  const meUrl = new URL("/api/auth/me", origin);
  const meRes = await fetch(meUrl, {
    headers: cookieHeader ? { cookie: cookieHeader } : undefined,
    cache: "no-store",
  });

  if (meRes.ok) {
    redirect(config.routes.dashboard);
  }

  if (meRes.status === 403) {
    let banned = true;
    try {
      const payload = (await meRes.json()) as ApiEnvelope<unknown>;
      banned = isAccountBannedMessage(payload?.message);
    } catch {
      // ignore parse errors
    }

    if (banned) {
      redirect("/logout?redirect=/banned");
    }
  }

  // If access token is missing/expired but refresh token exists, attempt a server-side refresh
  // to detect banned accounts before sending users into a white dashboard screen.
  if (meRes.status === 401 && refreshToken) {
    const refreshUrl = new URL("/api/auth/refresh", origin);
    const refreshRes = await fetch(refreshUrl, {
      method: "POST",
      headers: {
        ...(cookieHeader ? { cookie: cookieHeader } : {}),
        "content-type": "application/json",
      },
      body: "{}",
      cache: "no-store",
    });

    if (refreshRes.ok) {
      try {
        const refreshPayload = (await refreshRes.json()) as ApiEnvelope<{
          accessToken?: string;
        }>;
        const token = refreshPayload?.data?.accessToken;

        if (token) {
          const meAfterRefreshRes = await fetch(meUrl, {
            headers: {
              ...(cookieHeader ? { cookie: cookieHeader } : {}),
              Authorization: `Bearer ${token}`,
            },
            cache: "no-store",
          });

          if (meAfterRefreshRes.ok) {
            redirect(config.routes.dashboard);
          }

          if (meAfterRefreshRes.status === 403) {
            let banned = true;
            try {
              const payload = (await meAfterRefreshRes.json()) as ApiEnvelope<unknown>;
              banned = isAccountBannedMessage(payload?.message);
            } catch {
              // ignore
            }

            if (banned) {
              redirect("/logout?redirect=/banned");
            }
          }
        }
      } catch {
        // ignore
      }
    }
  }

  redirect("/logout?redirect=/login");
}
