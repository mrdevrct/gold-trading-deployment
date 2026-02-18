"use client";

import { useCallback, useEffect, useRef } from "react";

import { config } from "@/lib/config";
import { useAuthStore } from "@/store";
import { useWsStore } from "@/store/wsStore";
import { authApi } from "@/lib/api/endpoints";
import useWsSubscription from "@/hooks/useWsSubscription";
import type { WsMessage } from "@/lib/websocket/types";

type Props = {
  children: React.ReactNode;
};

/**
 * Mounts a single notification WebSocket for the dashboard area.
 * - Uses refreshToken endpoint to get a short-lived access token (same as dashboard page did)
 * - Connects once per logged-in user and keeps status in wsStore
 */
export function WebSocketProvider({ children }: Props) {
  const user = useAuthStore((s) => s.user);
  const userId = useAuthStore((s) => s.user?.id);
  const userRole = useAuthStore((s) => s.user?.role);
  const { connect, disconnect } = useWsStore();
  const refreshCurrentUser = useAuthStore((s) => s.refreshCurrentUser);
  const roleRefreshStateRef = useRef<{ inFlight: boolean; lastAt: number }>({
    inFlight: false,
    lastAt: 0,
  });

  const refreshAuthFromCookies = useCallback(async () => {
    const { shouldStopFetching } = useAuthStore.getState();
    // اگر باید متوقف شود (مثلاً کاربر بن شده)، دیگر refresh نکن
    if (shouldStopFetching) {
      return;
    }
    
    try {
      await authApi.refreshToken("");
    } catch {
      // ignore; fetchCurrentUser will handle 401/403
    }

    try {
      await refreshCurrentUser();
    } catch {
      // handled in store + layouts
    }
  }, [refreshCurrentUser]);

  useWsSubscription({
    types: "user_updated",
    handler: useCallback(
      (msg: WsMessage) => {
        const data = (msg as unknown as { data?: Record<string, unknown> }).data || {};
        const id = (data.userId as number) || (data.id as number);
        const nextRole = data.role as string | undefined;
        const updatedBy = (data.updatedBy as number) || (data.adminId as number);
        
        // فقط اگر کاربر فعلی به‌روزرسانی شده باشد
        if (!userId || id !== userId) return;
        
        // اگر نقش تغییر نکرده، نیازی به refresh نیست
        if (!nextRole || nextRole === userRole) return;
        
        // حتی اگر خود کاربر فعلی تغییرات را اعمال کرده باشد،
        // باید refresh کنیم تا state به‌روز شود و layout دسترسی جدید را ببیند

        // Role updates may arrive in bursts (e.g., updateUser runs multiple admin calls).
        // Deduplicate to avoid refresh/auth fetch loops and rate-limit hits.
        const now = Date.now();
        const state = roleRefreshStateRef.current;
        if (state.inFlight) return;
        // افزایش زمان debounce برای جلوگیری از 429
        if (now - state.lastAt < 3000) return;

        state.inFlight = true;
        state.lastAt = now;
        Promise.resolve(refreshAuthFromCookies()).finally(() => {
          roleRefreshStateRef.current.inFlight = false;
        });
      },
      [refreshAuthFromCookies, userId, userRole]
    ),
  });

  useEffect(() => {
    // Skip if WS features are disabled
    if (!config.features.notifications && !config.features.livePrices) {
      disconnect();
      return;
    }

    // Disconnect when no user is present
    if (!user) {
      disconnect();
      return;
    }

    let canceled = false;

    const bootstrap = async () => {
      try {
        // Reuse refreshToken flow to fetch an access token from cookies
        const res = await authApi.refreshToken("");
        const token = res.data?.accessToken;
        if (!token || canceled) return;
        connect(token);
      } catch {
        disconnect();
      }
    };

    bootstrap();

    return () => {
      canceled = true;
      disconnect();
    };
  }, [user, connect, disconnect]);

  return <>{children}</>;
}

export default WebSocketProvider;
