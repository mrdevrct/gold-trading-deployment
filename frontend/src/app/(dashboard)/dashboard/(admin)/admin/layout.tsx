"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

import { useAuthStore } from "@/store";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, initialized, isLoading, fetchCurrentUser } = useAuthStore();

  useEffect(() => {
    const { shouldStopFetching } = useAuthStore.getState();
    // اگر باید متوقف شود (مثلاً کاربر بن شده)، دیگر fetch نکن
    if (shouldStopFetching) {
      return;
    }
    
    if (!initialized) {
      fetchCurrentUser().catch(() => {
        /* handled in store */
      });
    }
  }, [initialized, fetchCurrentUser]);

  useEffect(() => {
    // Only redirect if we're sure the user is not authorized
    // Don't redirect while still loading or initializing
    if (!initialized || isLoading) return;
    
    // If user is null, wait a bit more - might still be loading
    if (!user) {
      // Give it a moment to load user data
      return;
    }
    
    const role = user?.role;
    const allowed = role === "admin" || role === "super_admin";
    if (!allowed) {
      const fallback = pathname?.startsWith("/dashboard") ? "/dashboard" : "/";
      router.replace(fallback);
    }
  }, [initialized, isLoading, user, user?.role, pathname, router]);

  if (!initialized || isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-primary text-secondary">
        در حال بررسی دسترسی...
      </div>
    );
  }

  const role = user?.role;
  const allowed = role === "admin" || role === "super_admin";
  if (!allowed) return null;

  return <>{children}</>;
}
