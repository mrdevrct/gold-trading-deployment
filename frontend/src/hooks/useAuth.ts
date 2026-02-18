import { useCallback, useEffect, useState } from "react";

import { config } from "@/lib/config";
import type { User } from "@/types/auth";

type PartialUser = Partial<User> & Record<string, unknown>;

const USER_STORAGE_KEYS = ["user", "user_full_name", "full_name", "username", "phone"];

const hasCsrfCookie = (): boolean => {
  if (typeof document === "undefined") return false;
  return document.cookie.split(";").some((cookie) => cookie.trim().startsWith(`${config.auth.csrfTokenKey}=`));
};

const parseStoredUser = (): PartialUser | null => {
  if (typeof window === "undefined") return null;

  const rawUser = localStorage.getItem("user");
  if (!rawUser) return null;

  try {
    return JSON.parse(rawUser) as PartialUser;
  } catch (error) {
    console.warn("Cannot parse stored user", error);
    return null;
  }
};

const parseFallbackName = (): string | null => {
  if (typeof window === "undefined") return null;

  for (const key of USER_STORAGE_KEYS.slice(1)) {
    const value = localStorage.getItem(key);
    if (value) return value;
  }
  return null;
};

export default function useAuth() {
  const [{ user, isAuthenticated }, setAuthState] = useState(() => {
    if (typeof window === "undefined") {
      return { user: null as PartialUser | null, isAuthenticated: false };
    }

    const parsedUser = parseStoredUser();
    const fallbackName = parseFallbackName();
    return {
      isAuthenticated: hasCsrfCookie(),
      user: parsedUser ?? (fallbackName ? ({ full_name: fallbackName } as PartialUser) : null),
    };
  });

  const syncAuthState = useCallback(() => {
    if (typeof window === "undefined") return;

    const parsedUser = parseStoredUser();
    const fallbackName = parseFallbackName();

    setAuthState({
      isAuthenticated: hasCsrfCookie(),
      user: parsedUser ?? (fallbackName ? ({ full_name: fallbackName } as PartialUser) : null),
    });
  }, []);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (!event.key || USER_STORAGE_KEYS.includes(event.key) || event.key === config.auth.accessTokenKey) {
        syncAuthState();
      }
    };

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [syncAuthState]);

  const displayName =
    (user?.full_name as string | undefined) ||
    (user?.username as string | undefined) ||
    (user?.phone as string | undefined) ||
    null;

  return {
    user,
    isAuthenticated,
    displayName,
    refresh: syncAuthState,
  };
}
