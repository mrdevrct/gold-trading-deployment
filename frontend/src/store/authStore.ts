import { create } from "zustand";

import authApi from "@/lib/api/auth";
import type { User } from "@/types/auth";

interface AuthState {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  error: string | null;
  initialized: boolean;
  lastStatus: number | null;
  isBanned: boolean;
  shouldStopFetching: boolean; // برای جلوگیری از لوپ بی‌نهایت
  fetchCurrentUser: () => Promise<void>;
  refreshCurrentUser: () => Promise<void>;
  setUser: (user: User | null) => void;
  logoutLocal: () => void;
  reset: () => void;
}

let fetchCurrentUserPromise: Promise<void> | null = null;
let lastFetchAttemptAt = 0;

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isLoading: false,
  isAuthenticated: false,
  error: null,
  initialized: false,
  lastStatus: null,
  isBanned: false,
  shouldStopFetching: false,

  setUser: (user) =>
    set({
      user,
      isAuthenticated: Boolean(user),
      error: null,
      initialized: true,
      isLoading: false,
      lastStatus: null,
      isBanned: false,
      shouldStopFetching: false,
    }),

  logoutLocal: () =>
    set({
      user: null,
      isAuthenticated: false,
    }),

  // Reset flags so next mount triggers a fresh fetch of /auth/me
  reset: () =>
    set({
      user: null,
      isAuthenticated: false,
      error: null,
      initialized: false,
      isLoading: false,
      lastStatus: null,
      isBanned: false,
      shouldStopFetching: false,
    }),

  fetchCurrentUser: async () => {
    const { initialized, refreshCurrentUser } = get();
    if (initialized) return;
    return refreshCurrentUser();
  },

  refreshCurrentUser: async () => {
    const { shouldStopFetching } = get();
    
    // اگر باید متوقف شود (مثلاً کاربر بن شده)، دیگر fetch نکن
    if (shouldStopFetching) {
      return;
    }

    const now = Date.now();
    // Avoid tight loops when multiple components (or WS bursts) trigger refresh at once.
    if (now - lastFetchAttemptAt < 800) {
      if (fetchCurrentUserPromise) return fetchCurrentUserPromise;
      return;
    }
    lastFetchAttemptAt = now;

    if (fetchCurrentUserPromise) {
      return fetchCurrentUserPromise;
    }

    fetchCurrentUserPromise = (async () => {
      set({ isLoading: true, error: null });

      try {
        const res = await authApi.me();
        if (res.success && res.data) {
          set({
            user: res.data,
            isAuthenticated: true,
            error: null,
            initialized: true,
            isLoading: false,
            lastStatus: 200,
            isBanned: false,
            shouldStopFetching: false,
          });
        } else {
          set({
            user: null,
            isAuthenticated: false,
            initialized: true,
            isLoading: false,
            error: res.message || null,
            lastStatus: null,
            isBanned: false,
            shouldStopFetching: false,
          });
        }
      } catch (error) {
        const status = (error as { response?: { status?: number } })?.response
          ?.status;
        const responseMessage = (
          error as {
            response?: { data?: { message?: string } };
          }
        )?.response?.data?.message;
        const normalizedMessage = String(responseMessage || "").toLowerCase();
        const isBanned =
          status === 403 &&
          (normalizedMessage.includes("بن شده") ||
            normalizedMessage.includes("account banned"));

        // فقط در بن واقعی یا ریت‌لیمیت fetch را متوقف کن
        const stopFetching = status === 429 || isBanned;
        const existingUser = get().user;
        
        set({
          // On 429 (rate-limit) keep the last known user to avoid kicking them to /banned.
          user: status === 429 ? existingUser : null,
          isAuthenticated: status === 429 ? Boolean(existingUser) : false,
          initialized: true,
          isLoading: false,
          error:
            status === 429
              ? "دسترسی شما موقتاً محدود شده است. لطفاً بعداً تلاش کنید."
            : isBanned
              ? "دسترسی شما محدود شده است."
              : (error as Error)?.message || null,
          lastStatus: status ?? null,
          isBanned,
          shouldStopFetching: stopFetching,
        });
      } finally {
        fetchCurrentUserPromise = null;
      }
    })();

    return fetchCurrentUserPromise;
  },
}));
