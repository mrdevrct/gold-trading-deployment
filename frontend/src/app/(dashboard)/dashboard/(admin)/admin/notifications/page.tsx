"use client";
import { useEffect, useMemo, useState } from "react";
import {
  Bell,
  CheckCircle2,
  CircleDot,
  Clock3,
  Loader2,
  Sparkles,
} from "lucide-react";

import PageHeader from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import { UserNotification } from "@/lib/api/types";
import { userApi } from "@/lib/api/endpoints";

type NotificationItem = {
  id: number | string;
  user_id?: number;
  type?: string;
  title: string;
  message: string;
  payload?: Record<string, unknown> & { order_id?: string | number };
  is_read: boolean;
  read_at?: string | null;
  created_at: string;
};

const formatDateTime = (value: string) =>
  new Intl.DateTimeFormat("fa-IR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));

const normalizeNotifications = (
  items: UserNotification[]
): NotificationItem[] =>
  items.map((item, index) => ({
    id: Number(item.id) || item.id || index + 1,
    title: item.title,
    message: item.message,
    type: item.type,
    payload: item.data,
    is_read:
      typeof item.read === "boolean"
        ? item.read
        : (item as unknown as { is_read?: boolean }).is_read ?? false,
    read_at: (item as unknown as { read_at?: string }).read_at ?? null,
    created_at: item.created_at,
  }));

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "unread" | "read">("all");
  const [activeId, setActiveId] = useState<number | string | null>(null);
  const [markingId, setMarkingId] = useState<number | string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  useEffect(() => {
    const fetchNotifications = async () => {
      try {
        setLoading(true);
        setError(null);
        const response = await userApi.getNotifications({ limit: 25 });
        if (response.success && response.data) {
          setNotifications(normalizeNotifications(response.data));
        } else {
          setNotifications([]);
          setError(response.message || "دریافت اعلان‌ها ناموفق بود");
        }
      } catch (error) {
        setNotifications([]);
        setError("خطا در دریافت اعلان‌ها");
      } finally {
        setLoading(false);
      }
    };

    fetchNotifications();
  }, []);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  );

  const filteredNotifications = useMemo(() => {
    if (filter === "unread") return notifications.filter((n) => !n.is_read);
    if (filter === "read") return notifications.filter((n) => n.is_read);
    return notifications;
  }, [notifications, filter]);

  const handleOpen = (id: number | string) => {
    setActiveId((prev) => (prev === id ? null : id));
  };

  const handleMarkAsRead = async (id: number | string) => {
    setMarkingId(id);
    setNotifications((prev) =>
      prev.map((notif) =>
        notif.id === id
          ? { ...notif, is_read: true, read_at: new Date().toISOString() }
          : notif
      )
    );

    try {
      await userApi.markNotificationRead(String(id));
    } catch (error) {
      console.warn("Mark notification read failed, kept local state:", error);
    } finally {
      setMarkingId(null);
    }
  };

  const handleMarkAllAsRead = async () => {
    if (notifications.every((n) => n.is_read)) return;
    setMarkingAll(true);
    setNotifications((prev) =>
      prev.map((notif) =>
        notif.is_read
          ? notif
          : { ...notif, is_read: true, read_at: new Date().toISOString() }
      )
    );

    try {
      await userApi.markAllNotificationsRead();
    } catch (error) {
      console.warn(
        "Mark all notifications read failed, kept local state:",
        error
      );
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div className="p-3 md:p-6 bg-bg min-h-screen">
      <PageHeader title="اعلان‌ها" className="mb-4 md:mb-6" />

      {error && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-800">
          <span className="text-sm font-semibold">{error}</span>
        </div>
      )}

      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
          <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
            <Bell size={22} />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-semibold text-gray-500">
              مجموع اعلان‌ها
            </p>
            <div className="flex items-center gap-2">
              <span className="text-2xl font-extrabold text-gray-900">
                {notifications.length.toLocaleString("fa-IR")}
              </span>
              <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                {unreadCount} خوانده نشده
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(["all", "unread", "read"] as const).map((item) => (
            <Button
              key={item}
              size="sm"
              variant={filter === item ? "default" : "secondary"}
              className={`rounded-lg px-4 ${
                filter === item ? "" : "bg-slate-900 hover:bg-slate-800"
              }`}
              onClick={() => setFilter(item)}
            >
              {item === "all"
                ? "همه"
                : item === "unread"
                ? "خوانده نشده"
                : "خوانده شده"}
            </Button>
          ))}
          <Button
            size="sm"
            className="rounded-lg px-4"
            disabled={markingAll || unreadCount === 0}
            onClick={handleMarkAllAsRead}
          >
            {markingAll ? (
              <span className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                در حال بروزرسانی
              </span>
            ) : (
              "علامت خوانده شدن همه"
            )}
          </Button>
        </div>
      </div>

      <div className="space-y-3">
        {loading ? (
          <div className="rounded-xl border border-gray-200 bg-white p-6 text-sm font-semibold text-gray-600 shadow-sm">
            در حال بارگذاری اعلان‌ها...
          </div>
        ) : filteredNotifications.length === 0 ? (
          <div className="flex items-center gap-3 rounded-xl border border-dashed border-gray-300 bg-white p-6 text-sm font-semibold text-gray-600 shadow-sm">
            <Sparkles className="h-5 w-5 text-amber-500" />
            اعلان جدیدی برای نمایش وجود ندارد.
          </div>
        ) : (
          filteredNotifications.map((notif) => {
            const isOpen = activeId === notif.id;
            const isUnread = !notif.is_read;

            return (
              <div
                key={notif.id}
                onClick={() => handleOpen(notif.id)}
                className={`relative cursor-pointer rounded-2xl border p-4 md:p-5 transition-all duration-200 ${
                  isUnread
                    ? "border-amber-200 bg-amber-50 shadow-[0_14px_38px_rgba(251,191,36,0.18)]"
                    : "border-gray-200 bg-white shadow-sm"
                } ${isOpen ? "ring-2 ring-amber-200" : ""}`}
              >
                <div className="absolute left-4 top-4">
                  {isUnread ? (
                    <CircleDot className="h-4 w-4 text-amber-500" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  )}
                </div>

                <div className="flex items-start gap-3">
                  <div
                    className={`flex h-12 w-12 items-center justify-center rounded-xl ${
                      isUnread
                        ? "bg-amber-100 text-amber-700"
                        : "bg-gray-100 text-gray-500"
                    }`}
                  >
                    <Bell size={20} />
                  </div>

                  <div className="flex-1 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <h3 className="text-base font-extrabold text-gray-900 md:text-lg">
                          {notif.title}
                        </h3>
                        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                          <span
                            className={`rounded-full px-3 py-1 ${
                              isUnread
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-100 text-emerald-700"
                            }`}
                          >
                            {isUnread ? "خوانده نشده" : "خوانده شده"}
                          </span>
                          {notif.type ? (
                            <span className="rounded-full bg-gray-100 px-3 py-1 text-gray-700">
                              نوع: {notif.type}
                            </span>
                          ) : null}
                          {notif.payload?.order_id ? (
                            <span className="rounded-full bg-gray-100 px-3 py-1 text-gray-700">
                              سفارش {String(notif.payload.order_id)}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 text-xs font-semibold text-gray-500">
                        <Clock3 className="h-4 w-4" />
                        <span>{formatDateTime(notif.created_at)}</span>
                      </div>
                    </div>

                    <p
                      className={`text-sm leading-7 text-gray-800 transition-all ${
                        isOpen ? "" : "max-h-16 overflow-hidden"
                      } ${!isUnread ? "text-gray-700" : ""}`}
                    >
                      {notif.message}
                    </p>

                    {isOpen && notif.is_read && notif.read_at ? (
                      <p className="text-xs font-semibold text-gray-500">
                        خوانده شده در {formatDateTime(notif.read_at)}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs font-semibold text-gray-500">
                    برای فعال شدن دکمه خواندن، اعلان را باز کنید.
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      className="rounded-lg bg-slate-900 px-4 hover:bg-slate-800"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpen(notif.id);
                      }}
                    >
                      {isOpen ? "بستن" : "مشاهده"}
                    </Button>
                    <Button
                      size="sm"
                      className="rounded-lg px-4"
                      disabled={
                        notif.is_read || markingId === notif.id || !isOpen
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        handleMarkAsRead(notif.id);
                      }}
                    >
                      {notif.is_read ? (
                        "خوانده شد"
                      ) : markingId === notif.id ? (
                        <span className="flex items-center gap-2">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          در حال ثبت
                        </span>
                      ) : (
                        "علامت به عنوان خوانده"
                      )}
                    </Button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
