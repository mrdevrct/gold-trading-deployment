"use client";

import React, { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

import Header from "@/components/layout/Header";
import Sidebar from "@/components/layout/Sidebar";
import useMediaQuery from "@/hooks/useMediaQuery";
import WebSocketProvider from "@/providers/WebSocketProvider";
import { useAuthStore, useUIStore } from "@/store";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const isDesktop = useMediaQuery("(min-width: 1280px)");
  const { sidebarOpen, setSidebarOpen } = useUIStore();
  const { user, isLoading, initialized, fetchCurrentUser, lastStatus, isBanned } = useAuthStore();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    setSidebarOpen(isDesktop);
  }, [isDesktop, setSidebarOpen]);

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
    if (initialized && !isLoading && !user) {
      // فقط وقتی بن واقعی تشخیص داده شده باشد به banned برو
      if (isBanned) {
        // Force a hard navigation so the /logout route handler can clear cookies reliably.
        window.location.replace("/logout?redirect=/banned");
        return;
      }
      const loginTarget = `/login?redirect=${encodeURIComponent(pathname || "/dashboard")}`;
      // On persistent 401s (expired/missing cookies), a client-side router replace can sometimes be flaky;
      // use a hard redirect, and clear cookies via /logout to avoid redirect loops.
      if (lastStatus === 401) {
        window.location.replace(`/logout?redirect=${encodeURIComponent(loginTarget)}`);
        return;
      }
      window.location.replace(loginTarget);
    }
  }, [initialized, isLoading, user, router, pathname, lastStatus, isBanned]);

  if (!initialized || isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-primary text-secondary">
        در حال بارگذاری...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-primary text-secondary">
        در حال انتقال...
      </div>
    );
  }

  return (
    <WebSocketProvider>
      <div
        className={`min-h-screen transition-all duration-300 ${
          sidebarOpen ? "md:mr-64" : ""
        }`}
      >
        <Header />
        <Sidebar />
        <div className="pb-8">{children}</div>
      </div>
    </WebSocketProvider>
  );
}
