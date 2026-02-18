"use client";

import { useEffect } from "react";

import { useAuthStore } from "@/store";

/**
 * AuthProvider
 * یک بار اطلاعات کاربر را از بک‌اند می‌گیرد و در zustand نگه می‌دارد
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { initialized, fetchCurrentUser } = useAuthStore();

  useEffect(() => {
    if (!initialized) {
      fetchCurrentUser().catch(() => {
        /* خطا در استور هندل می‌شود */
      });
    }
  }, [initialized, fetchCurrentUser]);

  return <>{children}</>;
}

export default AuthProvider;
