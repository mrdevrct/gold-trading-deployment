"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";

import { adminApi } from "@/lib/api/endpoints";
import { extractErrorMessage, type ApiClientError } from "@/lib/api/client";
import type { AdminUsersFilter } from "@/lib/api/types/admin";
import type { User } from "@/types";
import useWsSubscription from "@/hooks/useWsSubscription";
import useDebouncedCallback from "@/hooks/useDebouncedCallback";
import { useAuthStore } from "@/store";

interface UseAdminUsersResult {
  users: User[];
  loading: boolean;
  refreshing: boolean;
  paginationLoading: boolean;
  error: string | null;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  refresh: (params?: AdminUsersFilter) => Promise<void>;
  setPage: (page: number) => void;
}

/**
 * هوک دریافت لیست کاربران ادمین
 */
export default function useAdminUsers(
  initialParams: AdminUsersFilter = {}
): UseAdminUsersResult {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [paginationLoading, setPaginationLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pagination, setPagination] = useState({
    page: Number(initialParams.page) || 1,
    limit: Number(initialParams.limit) || 20,
    total: 0,
    totalPages: 1,
  });
  const initialParamsRef = useRef<AdminUsersFilter>(initialParams);
  const toastDedupRef = useRef<Record<number, number>>({});
  const currentParamsRef = useRef<AdminUsersFilter>(initialParams);
  const requestIdRef = useRef(0);
  const currentAdminId = useAuthStore((s) => s.user?.id);

  useEffect(() => {
    initialParamsRef.current = initialParams;
    currentParamsRef.current = initialParams;
  }, [initialParams]);

  const fetchUsers = useCallback(
    async (
      params?: AdminUsersFilter,
      mode: "initial" | "refresh" | "pagination" = "refresh"
    ) => {
      const requestId = ++requestIdRef.current;
      const nextParams = params || initialParamsRef.current;
      currentParamsRef.current = nextParams;

      try {
        if (mode === "initial") setLoading(true);
        else if (mode === "pagination") setPaginationLoading(true);
        else setRefreshing(true);
        setError(null);

        const response = await adminApi.getUsers(nextParams);

        if (requestId !== requestIdRef.current) return;

        const payload = response.data;
        const payloadRecord = payload as unknown as Record<string, unknown>;
        const nestedData = payloadRecord.data as Record<string, unknown> | undefined;

        const items =
          (payloadRecord.users as User[] | undefined) ||
          (payloadRecord.items as User[] | undefined) ||
          (nestedData?.users as User[] | undefined) ||
          (nestedData?.items as User[] | undefined) ||
          (Array.isArray(payload) ? (payload as User[]) : []);

        const paginationPayload = (payloadRecord.pagination ||
          nestedData?.pagination) as
          | {
              page?: number;
              limit?: number;
              total?: number;
              total_pages?: number;
              totalPages?: number;
            }
          | undefined;

        if (response.success) {
          setUsers(items as User[]);

          const page =
            Number(paginationPayload?.page) || Number(nextParams.page) || 1;
          const limit =
            Number(paginationPayload?.limit) || Number(nextParams.limit) || 20;
          const total =
            typeof paginationPayload?.total === "number"
              ? paginationPayload.total
              : items.length;
          const totalPagesRaw =
            Number(paginationPayload?.totalPages) ||
            Number(paginationPayload?.total_pages) ||
            Math.max(1, Math.ceil(total / Math.max(limit, 1)));

          setPagination({
            page,
            limit,
            total,
            totalPages: Math.max(totalPagesRaw, 1),
          });
          currentParamsRef.current = { ...nextParams, page, limit };

          if (!items.length) {
            setError("کاربری یافت نشد.");
          }
        } else {
          if (mode !== "pagination") setUsers([]);
          setError("دریافت کاربران با خطا مواجه شد.");
          if (mode !== "pagination") {
            setPagination((prev) => ({
              ...prev,
              page: 1,
              total: 0,
              totalPages: 1,
            }));
          }
        }
      } catch (err) {
        if (mode !== "pagination") setUsers([]);
        setError(extractErrorMessage(err as ApiClientError));
        if (mode !== "pagination") {
          setPagination((prev) => ({
            ...prev,
            page: 1,
            total: 0,
            totalPages: 1,
          }));
        }
      } finally {
        if (requestId !== requestIdRef.current) return;
        if (mode === "initial") setLoading(false);
        else if (mode === "pagination") setPaginationLoading(false);
        else setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    fetchUsers(initialParamsRef.current, "initial");
  }, [fetchUsers]);

  // Debounced refresh to avoid hammering the table when multiple WS events arrive
  // افزایش debounce برای جلوگیری از 429 errors
  const { debounced: scheduleWsRefresh } = useDebouncedCallback(
    () => fetchUsers(currentParamsRef.current, "refresh"),
    500
  );

  useWsSubscription({
    types: ["user_created", "user_updated"],
    handler: useCallback(
      (msg) => {
        const data = (msg as { data?: Record<string, unknown> }).data || {};
        const id = (data.userId as number) || (data.id as number);
        const updatedBy = (data.updatedBy as number) || (data.adminId as number);
        const now = Date.now();
        const name =
          (data.fullName as string) ||
          (data.full_name as string) ||
          (data.username as string) ||
          (id ? `کاربر #${id}` : "کاربر");

        const shouldSkipToast =
          msg.type === "user_updated" &&
          ((updatedBy && currentAdminId && updatedBy === currentAdminId) ||
            (id &&
              toastDedupRef.current[id] &&
              now - toastDedupRef.current[id] < 1200));

        if (!shouldSkipToast) {
          if (msg.type === "user_created") {
            toast.success(`کاربر جدید ${name} اضافه شد`);
          } else if (msg.type === "user_updated") {
            if (id) {
              toastDedupRef.current[id] = now;
            }
            const statusLabel =
              typeof data.is_active === "boolean"
                ? data.is_active
                  ? "فعال شد"
                  : "غیرفعال شد"
                : "به‌روزرسانی شد";
            toast.success(`اطلاعات ${name} ${statusLabel}`);
          }
        }

        // فقط اگر ادمین فعلی تغییرات را اعمال نکرده باشد، refresh می‌کنیم
        // چون اگر خودش اعمال کرده، state محلی قبلاً به‌روز شده
        if (!(updatedBy && currentAdminId && updatedBy === currentAdminId)) {
          scheduleWsRefresh();
        }
      },
      [currentAdminId, scheduleWsRefresh]
    ),
  });

  const refresh = (params?: AdminUsersFilter) =>
    fetchUsers(
      params ? { ...currentParamsRef.current, ...params } : currentParamsRef.current,
      "refresh"
    );

  const setPage = (page: number) => {
    const safeTotal = Math.max(1, pagination.totalPages || 1);
    const safePage = Math.max(1, Math.min(page, safeTotal));
    if (safePage === pagination.page || loading || paginationLoading) return;
    fetchUsers({ ...currentParamsRef.current, page: safePage }, "pagination");
  };

  return {
    users,
    loading,
    refreshing,
    paginationLoading,
    error,
    pagination,
    refresh,
    setPage,
  };
}
