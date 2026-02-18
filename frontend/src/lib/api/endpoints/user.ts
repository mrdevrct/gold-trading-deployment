/**
 * User API
 * مدیریت پروفایل و اطلاعات کاربر
 */

import type { ApiResponse } from "@/types";
import type { Order } from "../types/orders";
import type {
  StatementData,
  UpdateProfileRequest,
  UserActivity,
  UserLimits,
  UserNotification,
  UserProfile,
  UserStatistics,
  VIPProgress,
  VIPStatus,
} from "../types/user";

import apiClient from "../client";

export const userApi = {
  /**
   * دریافت پروفایل کاربر
   * GET /api/user/profile
   */
  getProfile: async (): Promise<ApiResponse<UserProfile>> => {
    const response = await apiClient.get<ApiResponse<UserProfile>>('/user/profile');
    return response.data;
  },

  /**
   * به‌روزرسانی پروفایل
   * PUT /api/user/profile
   */
  updateProfile: async (data: UpdateProfileRequest): Promise<ApiResponse<UserProfile>> => {
    const response = await apiClient.put<ApiResponse<UserProfile>>('/user/profile', data);
    return response.data;
  },

  /**
   * دریافت وضعیت VIP
   * GET /api/user/vip-status
   */
  getVIPStatus: async (): Promise<ApiResponse<VIPStatus>> => {
    const response = await apiClient.get<ApiResponse<VIPStatus>>('/user/vip-status');
    return response.data;
  },

  /**
   * دریافت پیشرفت VIP
   * GET /api/user/vip-progress
   */
  getVIPProgress: async (): Promise<ApiResponse<VIPProgress>> => {
    const response = await apiClient.get<ApiResponse<VIPProgress>>('/user/vip-progress');
    return response.data;
  },

  /**
   * دریافت آمار کاربر
   * GET /api/user/statistics
   */
  getStatistics: async (): Promise<ApiResponse<UserStatistics>> => {
    const response = await apiClient.get<ApiResponse<UserStatistics>>('/user/statistics');
    return response.data;
  },

  /**
   * دریافت محدودیت‌های کاربر
   * GET /api/user/limits
   */
  getLimits: async (): Promise<ApiResponse<UserLimits>> => {
    const response = await apiClient.get<ApiResponse<UserLimits>>('/user/limits');
    return response.data;
  },

  /**
   * دریافت سفارشات اخیر کاربر
   * GET /api/user/orders/recent
   */
  getRecentOrders: async (params?: {
    page?: number;
    limit?: number;
  }): Promise<ApiResponse<Order[]>> => {
    const response = await apiClient.get<ApiResponse<Order[]>>(
      "/user/orders/recent",
      { params }
    );
    return response.data;
  },

  /**
   * دریافت اعلان‌های کاربر
   * GET /api/user/notifications
   */
  getNotifications: async (params?: {
    page?: number;
    limit?: number;
    unread_only?: boolean;
  }): Promise<ApiResponse<UserNotification[]>> => {
    const response = await apiClient.get<ApiResponse<UserNotification[]>>('/user/notifications', {
      params,
    });
    return response.data;
  },

  /**
   * علامت‌گذاری اعلان به عنوان خوانده شده
   * PUT /api/user/notifications/:id/read
   */
  markNotificationRead: async (id: string): Promise<ApiResponse> => {
    const response = await apiClient.put<ApiResponse>(`/user/notifications/${id}/read`);
    return response.data;
  },

  /**
   * حذف یک اعلان
   * DELETE /api/user/notifications/:id
   */
  deleteNotification: async (id: string): Promise<ApiResponse> => {
    const response = await apiClient.delete<ApiResponse>(
      `/user/notifications/${id}`
    );
    return response.data;
  },

  /**
   * علامت‌گذاری همه اعلان‌ها به عنوان خوانده شده
   * (اندپوینت مستقیم در بک‌اند نداریم؛ به صورت دستی همه را خوانده می‌کنیم)
   */
  markAllNotificationsRead: async (): Promise<ApiResponse> => {
    const notificationsResponse = await apiClient.get<ApiResponse<UserNotification[]>>(
      "/user/notifications"
    );

    const items = notificationsResponse.data.data || [];
    await Promise.all(
      items.map((item) =>
        apiClient.put<ApiResponse>(`/user/notifications/${item.id}/read`)
      )
    );

    return {
      success: true,
      message: "تمام اعلان‌ها خوانده شد",
    } as ApiResponse;
  },

  /**
   * لاگ فعالیت کاربر
   * GET /api/user/activity
   */
  getActivity: async (params?: {
    page?: number;
    limit?: number;
  }): Promise<
    ApiResponse<{ activities: UserActivity[]; pagination: Record<string, number> }>
  > => {
    const response = await apiClient.get<
      ApiResponse<{ activities: UserActivity[]; pagination: Record<string, number> }>
    >("/user/activity", { params });
    return response.data;
  },

  /**
   * دریافت صورتحساب کاربر
   * GET /api/user/statement
   */
  getStatement: async (params?: {
    range?: string;
    from?: string;
    to?: string;
    page?: number;
    pageSize?: number;
  }): Promise<ApiResponse<StatementData>> => {
    const response = await apiClient.get<ApiResponse<StatementData>>(
      "/user/statement",
      { params }
    );
    return response.data;
  },
};

export type {
  StatementData,
  StatementEntry,
  UpdateProfileRequest,
  UserActivity,
  UserLimits,
  UserNotification,
  UserProfile,
  UserStatistics,
  VIPProgress,
  VIPStatus,
} from "../types/user";

export default userApi;
