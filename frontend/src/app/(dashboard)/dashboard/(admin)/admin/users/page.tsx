"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Edit, Loader2, RefreshCw, Users as UsersIcon } from "lucide-react";
import toast from "react-hot-toast";
import type { User } from "@/types";
import { config } from "@/lib/config";
import { adminApi } from "@/lib/api/admin";
import EditUserModal from "@/components/modals/EditUserModal";
import DataTable, { type TableColumn } from "@/components/shared/DataTable";
import PageHeader from "@/components/shared/PageHeader";
import Pagination from "@/components/shared/Pagination";
import { useAdminUsers } from "@/hooks";
import { useAuthStore } from "@/store";

export default function UsersManagementPage() {
  const initialQuery = useMemo(() => ({ page: 1, limit: 20 }), []);
  const [users, setUsers] = useState<User[]>([]);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [banLoadingId, setBanLoadingId] = useState<number | null>(null);

  const {
    users: fetchedUsers,
    loading,
    refreshing,
    paginationLoading,
    error,
    refresh,
    pagination,
    setPage,
  } = useAdminUsers(initialQuery);
  const currentUser = useAuthStore((s) => s.user);

  useEffect(() => {
    setUsers(fetchedUsers);
  }, [fetchedUsers]);

  const getRoleLabel = useCallback((role: string) => {
    return (
      config.userRoles[role as keyof typeof config.userRoles]?.label || role
    );
  }, []);

  const handleEdit = useCallback((user: User) => {
    setSelectedUser(user);
    setIsEditModalOpen(true);
  }, []);

  const handleCloseModal = useCallback(() => {
    setIsEditModalOpen(false);
    setSelectedUser(null);
  }, []);

  const refreshCurrentUser = useAuthStore((s) => s.refreshCurrentUser);
  
  const handleUpdateSuccess = useCallback((updatedUser: User) => {
    setUsers(
      users.map((user) =>
        user.id === updatedUser.id ? { ...user, ...updatedUser } : user
      )
    );
    
    // اگر نقش کاربر فعلی تغییر کرده، باید state را refresh کنیم
    // تا layout دسترسی جدید را ببیند
    if (currentUser?.id === updatedUser.id && currentUser?.role !== updatedUser.role) {
      // WebSocket باید refresh کند، اما برای اطمینان یک بار دیگر refresh می‌کنیم
      setTimeout(() => {
        refreshCurrentUser().catch(() => {
          // ignore errors
        });
      }, 500);
    }
  }, [users, currentUser?.id, currentUser?.role, refreshCurrentUser]);

  const handleToggleBan = useCallback(async (user: User) => {
    if (currentUser?.role !== "super_admin") {
      toast.error("فقط سوپر ادمین می‌تواند بن کند");
      return;
    }
    if (currentUser?.id === user.id) {
      toast.error("نمی‌توانید حساب خود را بن کنید");
      return;
    }

    setBanLoadingId(user.id);
    try {
      if (user.is_banned) {
        const res = await adminApi.unbanUser(user.id);
        if (res.success) {
          toast.success("بن کاربر برداشته شد");
        } else {
          toast.error(res.message || "خطا در حذف بن");
        }
      } else {
        const res = await adminApi.banUser(user.id);
        if (res.success) {
          toast.success("کاربر بن شد");
        } else {
          toast.error(res.message || "خطا در بن کردن کاربر");
        }
      }
    } catch (err) {
      toast.error((err as Error)?.message || "خطای غیرمنتظره");
    } finally {
      setBanLoadingId(null);
      refresh();
    }
  }, [currentUser?.id, currentUser?.role, refresh]);

  const columns: TableColumn<User>[] = useMemo(
    () => [
      {
        key: "id",
        header: "ID",
        align: "right",
        render: (row) => `#${row.id}`,
      },
      { key: "username", header: "نام کاربری", align: "right" },
      {
        key: "full_name",
        header: "نام کامل",
        align: "right",
        render: (row) => row.full_name || <span className="text-gray-400">-</span>,
      },
      { key: "phone", header: "شماره تلفن", align: "right" },
      {
        key: "role",
        header: "سطح کاربری",
        align: "center",
        render: (row) => (
          <span className="inline-flex items-center px-3 py-1.5 text-xs font-bold rounded-full bg-gradient-to-r from-yellow-400 to-yellow-500 text-black shadow">
            {getRoleLabel(row.role)}
          </span>
        ),
      },
      {
        key: "daily_limit",
        header: "محدودیت روزانه",
        align: "center",
        render: (row) =>
          row.daily_limit ? (
            <span className="text-yellow-700 font-semibold">
              {row.daily_limit.toLocaleString("fa-IR")} تومان
            </span>
          ) : (
            <span className="text-gray-400">بدون محدودیت</span>
          ),
      },
      {
        key: "transaction_limit",
        header: "محدودیت معامله",
        align: "center",
        render: (row) =>
          row.transaction_limit ? (
            <span className="text-yellow-700 font-semibold">
              {row.transaction_limit.toLocaleString("fa-IR")} تومان
            </span>
          ) : (
            <span className="text-gray-400">بدون محدودیت</span>
          ),
      },
      {
        key: "is_active",
        header: "وضعیت",
        align: "center",
        render: (row) => {
          const isEnabled = row.is_active && row.is_verified;
          return (
            <span
              className={`inline-flex items-center px-3 py-1.5 text-xs font-bold rounded-full shadow ${
                isEnabled ? "bg-green-500/90 text-white" : "bg-rose-500/90 text-white"
              }`}
            >
              {isEnabled ? "✓ فعال" : "✗ غیرفعال"}
            </span>
          );
        },
      },
      ...(process.env.NEXT_PUBLIC_ENABLE_USER_BAN !== "0"
        ? [
            {
              key: "is_banned",
              header: "بن",
              align: "center" as const,
              render: (row) =>
                row.is_banned ? (
                  <span className="inline-flex items-center px-3 py-1.5 text-xs font-bold rounded-full bg-rose-600 text-white shadow">
                    بن شده
                  </span>
                ) : (
                  <span className="inline-flex items-center px-3 py-1.5 text-xs font-bold rounded-full bg-emerald-500/90 text-white shadow">
                    آزاد
                  </span>
                ),
            },
          ] as TableColumn<User>[]
        : []),
      {
        key: "actions",
        header: "عملیات",
        align: "center",
        render: (row) => (
          <div className="flex items-center justify-center gap-2">
            <button
              onClick={() => handleEdit(row)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-green-500 to-green-600 text-white font-bold rounded-xl hover:from-green-600 hover:to-green-700 shadow-md hover:shadow-lg transition-all duration-300 transform hover:scale-105"
            >
              <Edit className="w-4 h-4" />
              ویرایش
            </button>
            {currentUser?.role === "super_admin" && process.env.NEXT_PUBLIC_ENABLE_USER_BAN !== "0" && (
              <button
                onClick={() => handleToggleBan(row)}
                disabled={banLoadingId === row.id}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl font-bold shadow-md transition-all duration-300 ${
                  row.is_banned
                    ? "bg-emerald-500 text-white hover:bg-emerald-600"
                    : "bg-red-500 text-white hover:bg-red-600"
                } ${banLoadingId === row.id ? "opacity-70 cursor-not-allowed" : ""}`}
              >
                {row.is_banned ? "رفع بن" : "بن کردن"}
              </button>
            )}
          </div>
        ),
      },
    ],
    [banLoadingId, currentUser?.role, getRoleLabel, handleEdit, handleToggleBan]
  );

  const safeTotalPages = Math.max(1, pagination.totalPages || 1);
  const isPaginationDisabled = loading || refreshing || paginationLoading;

  return (
    <div className="p-3 md:p-6 bg-bg min-h-screen">
      <PageHeader title="مدیریت کاربران" className="mb-4 md:mb-6" />

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-700 shadow-sm">
          <UsersIcon className="h-5 w-5" />
          <span className="text-sm font-semibold">{error}</span>
        </div>
      )}

      <div className="mb-4 flex justify-end">
        <button
          onClick={() => refresh()}
          className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60"
          disabled={loading || refreshing}
        >
          <span>بروزرسانی</span>
          {(loading || refreshing) && (
            <span className="h-3 w-3 animate-spin rounded-full border border-gray-400 border-t-transparent" />
          )}
          {!loading && !refreshing && <RefreshCw className="h-4 w-4" />}
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <DataTable
          columns={columns}
          data={users}
          loading={loading || refreshing}
          loadingText="در حال بارگذاری..."
          tableClassName="min-w-[1100px] w-full border border-gray-200"
          headerRowClassName="bg-gray-100"
          headerCellClassName="px-6 py-4 text-sm font-bold text-gray-900 border border-gray-200"
          bodyRowClassName="hover:bg-gray-50 transition-colors divide-y divide-gray-100"
          bodyCellClassName="px-6 py-4 text-sm text-gray-800 border border-gray-200 whitespace-nowrap"
          emptyText={
            <div className="flex flex-col items-center gap-3 py-6">
              <div className="p-4 bg-gray-100 rounded-full">
                <UsersIcon className="w-8 h-8 text-gray-400" />
              </div>
              <p className="text-gray-500 font-medium">
                کاربری یافت نشد
              </p>
            </div>
          }
        />

        <div className="relative">
          {paginationLoading && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/60 backdrop-blur-sm">
              <Loader2 className="h-5 w-5 animate-spin text-amber-600" />
            </div>
          )}
          <Pagination
            page={pagination.page}
            totalPages={safeTotalPages}
            totalItems={pagination.total}
            pageSize={pagination.limit}
            onPageChange={setPage}
            canNext={!isPaginationDisabled && pagination.page < safeTotalPages}
            canPrev={!isPaginationDisabled && pagination.page > 1}
          />
        </div>
      </div>

      <EditUserModal
        isOpen={isEditModalOpen}
        user={selectedUser}
        onClose={handleCloseModal}
        onSuccess={handleUpdateSuccess}
      />
    </div>
  );
}
