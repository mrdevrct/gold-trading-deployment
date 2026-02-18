/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Admin API
 * مدیریت پنل ادمین
 */

import type { ApiResponse, PaginatedResponse } from "@/types";

import apiClient from "../client";
import type {
  AdminLog,
  AdminOrdersFilter,
  AdminPriceRow,
  AdminStats,
  AdminUser,
  AdminUsersFilter,
  Extension,
  ExtensionHealth,
  MonitoringSnapshot,
  BanUserRequest,
  QueueStatus,
  QueueItemsResponse,
  QueueProcessingResponse,
  StatementResponse,
  SystemSetting,
  TradingFlag,
  TradingStatus,
  UpdateUserFeeRequest,
  UpdateUserLimitsRequest,
  UpdateUserRequest,
  UpdateUserRoleRequest,
  UpdateUserStatusRequest,
  VIPTierConfig,
  PriceHistoryResponse,
} from "../types/admin";
import type { Order } from "../types/orders";

export const adminApi = {
  // ==================== Users ====================

  /**
   * دریافت لیست کاربران
   * GET /api/admin/users
   */
  getUsers: async (
    filters?: AdminUsersFilter
  ): Promise<
    ApiResponse<{
      users: AdminUser[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>
  > => {
    const response = await apiClient.get<
      ApiResponse<{
        users: AdminUser[];
        pagination: { page: number; limit: number; total: number; totalPages: number };
      }>
    >(
      "/admin/users",
      {
        params: filters,
      }
    );
    return response.data;
  },

  /**
   * دریافت اطلاعات یک کاربر
   * GET /api/admin/users/:id
   */
  getUser: async (id: number): Promise<ApiResponse<AdminUser>> => {
    const response = await apiClient.get<
      ApiResponse<{ user: AdminUser; stats?: Record<string, unknown> }>
    >(`/admin/users/${id}`);

    // بک‌اند آبجکت user را برمی‌گرداند؛ برای سادگی همان را تحویل می‌دهیم
    if (response.data?.data && (response.data.data as any).user) {
      return {
        ...response.data,
        data: (response.data.data as any).user,
      } as ApiResponse<AdminUser>;
    }

    return {
      ...response.data,
      data: response.data.data as unknown as AdminUser,
    };
  },

  /**
   * به‌روزرسانی کاربر (چند متد بکند را فراخوانی می‌کند)
   */
  updateUser: async (
    id: number,
    data: UpdateUserRequest
  ): Promise<ApiResponse<AdminUser>> => {
    const updateCalls: Array<Promise<unknown>> = [];

    if (data.user_fee !== undefined) {
      updateCalls.push(
        adminApi.updateUserFee(id, { user_fee: data.user_fee })
      );
    }

    if (
      data.daily_purchase_limit !== undefined ||
      data.transaction_limit !== undefined
    ) {
      updateCalls.push(
        adminApi.updateUserLimits(id, {
          daily_purchase_limit:
            data.daily_purchase_limit !== undefined
              ? data.daily_purchase_limit
              : null,
          transaction_limit:
            data.transaction_limit !== undefined
              ? data.transaction_limit
              : null,
        })
      );
    }

    if (data.role) {
      updateCalls.push(adminApi.updateUserRole(id, { role: data.role }));
    }

    if (typeof data.is_active === "boolean") {
      updateCalls.push(
        adminApi.updateUserStatus(id, { is_active: data.is_active })
      );
    }

    // اجرای به‌روزرسانی‌ها به صورت همزمان
    if (updateCalls.length > 0) {
      await Promise.all(updateCalls);
    }

    // دریافت اطلاعات جدید کاربر
    return adminApi.getUser(id);
  },

  /**
   * به‌روزرسانی کارمزد کاربر
   * PUT /api/admin/users/:id/fee
   */
  updateUserFee: async (
    id: number,
    data: UpdateUserFeeRequest
  ): Promise<ApiResponse<AdminUser>> => {
    const response = await apiClient.put<ApiResponse<AdminUser>>(
      `/admin/users/${id}/fee`,
      data
    );
    return response.data;
  },

  /**
   * به‌روزرسانی محدودیت‌های خرید کاربر
   * PUT /api/admin/users/:id/limits
   */
  updateUserLimits: async (
    id: number,
    data: UpdateUserLimitsRequest
  ): Promise<ApiResponse<AdminUser>> => {
    const response = await apiClient.put<ApiResponse<AdminUser>>(
      `/admin/users/${id}/limits`,
      data
    );
    return response.data;
  },

  /**
   * به‌روزرسانی نقش کاربر
   * PUT /api/admin/users/:id/role
   */
  updateUserRole: async (
    id: number,
    data: UpdateUserRoleRequest
  ): Promise<ApiResponse<AdminUser>> => {
    const response = await apiClient.put<ApiResponse<AdminUser>>(
      `/admin/users/${id}/role`,
      data
    );
    return response.data;
  },

  /**
   * تغییر وضعیت فعال بودن کاربر
   * PUT /api/admin/users/:id/status
   */
  updateUserStatus: async (
    id: number,
    data: UpdateUserStatusRequest
  ): Promise<ApiResponse<AdminUser>> => {
    const response = await apiClient.put<ApiResponse<AdminUser>>(
      `/admin/users/${id}/status`,
      data
    );
    return response.data;
  },

  /**
   * بن/مسدود کردن کاربر (سوپر ادمین)
   * POST /api/admin/users/:id/ban
   */
  banUser: async (
    id: number,
    data?: BanUserRequest
  ): Promise<ApiResponse<AdminUser>> => {
    const response = await apiClient.post<ApiResponse<AdminUser>>(
      `/admin/users/${id}/ban`,
      data || {}
    );
    return response.data;
  },

  /**
   * آزاد کردن کاربر (سوپر ادمین)
   * POST /api/admin/users/:id/unban
   */
  unbanUser: async (id: number): Promise<ApiResponse<AdminUser>> => {
    const response = await apiClient.post<ApiResponse<AdminUser>>(
      `/admin/users/${id}/unban`
    );
    return response.data;
  },

  // ==================== Orders ====================

  /**
   * دریافت لیست سفارشات (ادمین)
   * GET /api/admin/orders
   */
  getOrders: async (
    filters?: AdminOrdersFilter
  ): Promise<PaginatedResponse<Order>> => {
    const paramsWithDefaults: AdminOrdersFilter = {
      page: 1,
      limit: 50,
      ...filters,
    };

    const response = await apiClient.get<PaginatedResponse<Order>>(
      "/admin/orders",
      {
        params: paramsWithDefaults,
      }
    );
    return response.data;
  },

  /**
   * دریافت جزئیات سفارش (ادمین)
   * GET /api/admin/orders/:id
   */
  getOrder: async (id: number): Promise<ApiResponse<Order>> => {
    const response = await apiClient.get<ApiResponse<Order>>(
      `/admin/orders/${id}`
    );
    return response.data;
  },

  /**
   * داشبورد مانیتورینگ (سوپر ادمین)
   * GET /api/admin/monitoring
   */
  getMonitoring: async (): Promise<ApiResponse<MonitoringSnapshot>> => {
    const response = await apiClient.get<ApiResponse<MonitoringSnapshot>>(
      "/admin/monitoring"
    );
    return response.data;
  },

  // ==================== Stats ====================

  /**
   * دریافت آمار کلی
   * GET /api/admin/stats/overview
   */
  getStats: async (): Promise<ApiResponse<AdminStats>> => {
    const response = await apiClient.get<ApiResponse<AdminStats>>(
      "/admin/stats/overview"
    );
    return response.data;
  },

  /**
   * دریافت آمار سفارشات
   * GET /api/admin/stats/orders
   */
  getOrderStats: async (params?: {
    from_date?: string;
    to_date?: string;
  }): Promise<ApiResponse<Record<string, unknown>>> => {
    const response = await apiClient.get<ApiResponse<Record<string, unknown>>>(
      "/admin/stats/orders",
      { params }
    );
    return response.data;
  },

  /**
   * دریافت آمار درآمد
   * GET /api/admin/stats/revenue
   */
  getRevenueStats: async (params?: {
    from_date?: string;
    to_date?: string;
    group_by?: "day" | "week" | "month";
  }): Promise<ApiResponse<Record<string, unknown>>> => {
    const response = await apiClient.get<ApiResponse<Record<string, unknown>>>(
      "/admin/stats/revenue",
      { params }
    );
    return response.data;
  },

  /**
   * دریافت آمار کاربران
   * GET /api/admin/stats/users
   */
  getUserStats: async (): Promise<ApiResponse<Record<string, unknown>>> => {
    const response = await apiClient.get<ApiResponse<Record<string, unknown>>>(
      "/admin/stats/users"
    );
    return response.data;
  },

  // ==================== Settings ====================

  /**
   * دریافت تنظیمات سیستم
   * GET /api/admin/settings
   */
  getSettings: async (): Promise<
    ApiResponse<Record<string, SystemSetting>>
  > => {
    const response = await apiClient.get<ApiResponse<Record<string, SystemSetting>>>(
      "/admin/settings"
    );
    return response.data;
  },

  /**
   * به‌روزرسانی تنظیمات
   * PUT /api/admin/settings
   */
  updateSettings: async (
    settings: Record<string, string | number | boolean>
  ): Promise<ApiResponse> => {
    const response = await apiClient.put<ApiResponse>(
      "/admin/settings",
      settings
    );
    return response.data;
  },

  /**
   * دریافت لاگ‌های سیستم (سوپرادمین)
   * GET /api/admin/logs
   */
  getLogs: async (params?: {
    page?: number;
    limit?: number;
    level?: string;
  }): Promise<
    ApiResponse<{
      logs: AdminLog[];
      pagination: {
        page: number;
        limit: number;
        total: number;
        totalPages?: number;
      };
    }>
  > => {
    const response = await apiClient.get<
      ApiResponse<{
        logs: AdminLog[];
        pagination: {
          page: number;
          limit: number;
          total: number;
          totalPages?: number;
        };
      }>
    >("/admin/logs", {
      params,
    });
    return response.data;
  },

  // ==================== Extensions ====================

  /**
   * دریافت لیست اکستنشن‌ها
   * GET /api/admin/extensions
   */
  getExtensions: async (): Promise<ApiResponse<Extension[]>> => {
    const response = await apiClient.get<ApiResponse<Extension[]>>(
      "/admin/extensions"
    );
    return response.data;
  },

  /**
   * دریافت جزئیات یک اکستنشن
   * GET /api/admin/extensions/:extId
   */
  getExtensionDetails: async (
    extId: string
  ): Promise<ApiResponse<Extension>> => {
    const response = await apiClient.get<ApiResponse<Extension>>(
      `/admin/extensions/${extId}`
    );
    return response.data;
  },

  /**
   * دریافت وضعیت سلامت یک اکستنشن
   * GET /api/admin/extensions/:extId/health
   */
  getExtensionHealth: async (
    extId: string
  ): Promise<ApiResponse<ExtensionHealth>> => {
    const response = await apiClient.get<ApiResponse<ExtensionHealth>>(
      `/admin/extensions/${extId}/health`
    );
    return response.data;
  },

  /**
   * حذف ثبت اکستنشن
   * DELETE /api/admin/extensions/:extId
   */
  unregisterExtension: async (extId: string): Promise<ApiResponse> => {
    const response = await apiClient.delete<ApiResponse>(
      `/admin/extensions/${extId}`
    );
    return response.data;
  },

  // ==================== VIP Tiers ====================

  /**
   * دریافت تنظیمات سطوح VIP
   * GET /api/admin/vip/tiers
   */
  getVIPTiers: async (): Promise<ApiResponse<VIPTierConfig[]>> => {
    const response = await apiClient.get<ApiResponse<VIPTierConfig[]>>(
      "/admin/vip/tiers"
    );
    return response.data;
  },

  /**
   * به‌روزرسانی سطوح VIP
   * PUT /api/admin/vip/tiers
   */
  updateVIPTiers: async (
    tiers: VIPTierConfig[]
  ): Promise<ApiResponse> => {
    const response = await apiClient.put<ApiResponse>("/admin/vip/tiers", {
      tiers,
    });
    return response.data;
  },

  /**
   * به‌روزرسانی یک سطح VIP (ساده شده با همان اندپوینت اصلی)
   */
  updateVIPTier: async (
    tier: number,
    data: Partial<VIPTierConfig>
  ): Promise<ApiResponse> => {
    const response = await apiClient.put<ApiResponse>(
      "/admin/vip/tiers",
      {
        tiers: [{ tier, ...data }],
      }
    );
    return response.data;
  },

  // ==================== Statements ====================

  /**
   * دریافت صورتحساب کاربر (ادمین)
   * GET /api/admin/statement/:userId
   */
  getUserStatement: async (
    userId: number,
    params?: { range?: string; from?: string; to?: string; page?: number; pageSize?: number }
  ): Promise<ApiResponse<StatementResponse>> => {
    const response = await apiClient.get<ApiResponse<StatementResponse>>(
      `/admin/statement/${userId}`,
      { params }
    );
    return response.data;
  },

  // ==================== Cache & Queue ====================

  /**
   * پاک کردن کش
   * POST /api/admin/cache/clear
   */
  clearCache: async (pattern?: string): Promise<ApiResponse> => {
    const response = await apiClient.post<ApiResponse>("/admin/cache/clear", {
      pattern,
    });
    return response.data;
  },

  /**
   * دریافت وضعیت صف
   * GET /api/admin/queue/status
   */
  getQueueStatus: async (): Promise<ApiResponse<QueueStatus>> => {
    const response = await apiClient.get<ApiResponse<QueueStatus>>(
      "/admin/queue/status"
    );
    return response.data;
  },

  /**
   * دریافت آیتم‌های صف (پیجینیت)
   * GET /api/admin/queue/items
   */
  getQueueItems: async (params?: {
    page?: number;
    limit?: number;
  }): Promise<ApiResponse<QueueItemsResponse>> => {
    const response = await apiClient.get<ApiResponse<QueueItemsResponse>>(
      "/admin/queue/items",
      { params }
    );
    return response.data;
  },

  /**
   * دریافت سفارش‌های در حال پردازش
   * GET /api/admin/queue/processing
   */
  getQueueProcessing: async (params?: {
    page?: number;
    limit?: number;
  }): Promise<ApiResponse<QueueProcessingResponse>> => {
    const response = await apiClient.get<ApiResponse<QueueProcessingResponse>>(
      "/admin/queue/processing",
      { params }
    );
    return response.data;
  },

  /**
   * پاک کردن صف
   * POST /api/admin/queue/clear
   */
  clearQueue: async (): Promise<ApiResponse> => {
    const response = await apiClient.post<ApiResponse>("/admin/queue/clear");
    return response.data;
  },

  // ==================== Trading ====================

  /**
   * دریافت وضعیت فعلی بازار (سراسری)
   * GET /api/trading/status
   */
  getTradingStatus: async (): Promise<ApiResponse<TradingStatus>> => {
    const response = await apiClient.get<ApiResponse<TradingStatus>>(
      "/trading/status"
    );
    return response.data;
  },

  /**
   * دریافت فلگ‌های دسترسی ترید هر محصول
   * GET /api/admin/trading/flags
   */
  getTradingFlags: async (): Promise<ApiResponse<TradingFlag[]>> => {
    const response = await apiClient.get<ApiResponse<TradingFlag[]>>(
      "/admin/trading/flags"
    );
    return response.data;
  },

  /**
   * به‌روزرسانی فلگ ترید یک محصول
   * PUT /api/admin/trading/flags/:productType
   */
  updateTradingFlag: async (
    productType: string,
    data: { is_enabled: boolean; reason?: string | null }
  ): Promise<ApiResponse<TradingFlag>> => {
    const response = await apiClient.put<ApiResponse<TradingFlag>>(
      `/admin/trading/flags/${productType}`,
      data
    );
    return response.data;
  },

  /**
   * به‌روزرسانی وضعیت سراسری بازار (باز/بسته)
   * POST /api/admin/trading/status
   */
  updateTradingStatus: async (data: {
    isOpen: boolean;
    nextOpenAt?: string | null;
  }): Promise<ApiResponse<TradingStatus>> => {
    const response = await apiClient.post<ApiResponse<TradingStatus>>(
      "/admin/trading/status",
      data
    );
    return response.data;
  },

  // ==================== Prices (Admin) ====================

  /**
   * دریافت قیمت‌ها (نمای ادمین)
   * GET /api/admin/prices
   */
  getPrices: async (): Promise<ApiResponse<Record<string, AdminPriceRow>>> => {
    const response = await apiClient.get<
      ApiResponse<Record<string, AdminPriceRow>>
    >("/admin/prices");
    return response.data;
  },

  /**
   * رفرش قیمت‌ها
   * PUT /api/admin/prices/refresh
   */
  refreshPrices: async (): Promise<ApiResponse> => {
    const response = await apiClient.put<ApiResponse>("/admin/prices/refresh");
    return response.data;
  },

  /**
   * دریافت هیستوری قیمت محصول (ادمین)
   * GET /api/admin/prices/history
   */
  getPriceHistory: async (
    productType: string,
    options: {
      hours?: number;
      page?: number;
      limit?: number;
      includeChart?: boolean;
      chartLimit?: number;
    } = {}
  ): Promise<ApiResponse<PriceHistoryResponse>> => {
    const {
      hours = 24,
      page = 1,
      limit = 20,
      includeChart = true,
      chartLimit,
    } = options;

    const response = await apiClient.get<ApiResponse<PriceHistoryResponse>>(
      "/admin/prices/history",
      {
        params: {
          productType,
          hours,
          page,
          limit,
          includeChart,
          ...(chartLimit ? { chartLimit } : {}),
        },
      }
    );
    return response.data;
  },
};

export type {
  AdminLog,
  AdminOrdersFilter,
  AdminBestPrice,
  AdminPriceSource,
  AdminPriceRow,
  PriceHistoryEntry,
  PriceHistoryResponse,
  AdminStats,
  AdminUser,
  AdminUsersFilter,
  Extension,
  ExtensionHealth,
  QueueItem,
  QueueProcessingItem,
  QueueStatus,
  QueueItemsResponse,
  QueueProcessingResponse,
  StatementItem,
  StatementResponse,
  SystemSetting,
  MonitoringSnapshot,
  TradingFlag,
  TradingStatus,
  UpdateUserFeeRequest,
  UpdateUserLimitsRequest,
  UpdateUserRequest,
  UpdateUserRoleRequest,
  UpdateUserStatusRequest,
  VIPTierConfig,
} from "../types/admin";

export default adminApi;
