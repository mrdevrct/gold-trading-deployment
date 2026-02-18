/**
 * Orders API
 * مدیریت سفارشات
 */

import type { ApiResponse, PaginatedResponse } from "@/types";

import type {
  CreateOrderRequest,
  Order,
  OrderStats,
  OrderStatusResponse,
  OrdersFilter,
} from "../types/orders";
import apiClient from "../client";

export const ordersApi = {
  /**
   * ایجاد سفارش جدید
   * POST /api/orders
   */
  create: async (data: CreateOrderRequest): Promise<ApiResponse<Order>> => {
    const response = await apiClient.post<ApiResponse<Order>>("/orders", data);
    return response.data;
  },

  /**
   * دریافت لیست سفارشات
   * GET /api/orders
   */
  getAll: async (filters?: OrdersFilter): Promise<PaginatedResponse<Order>> => {
    const response = await apiClient.get<PaginatedResponse<Order>>("/orders", {
      params: filters,
    });
    return response.data;
  },

  /**
   * دریافت جزئیات یک سفارش
   * GET /api/orders/:id
   */
  getById: async (id: number | string): Promise<ApiResponse<Order>> => {
    const response = await apiClient.get<ApiResponse<Order>>(`/orders/${id}`);
    return response.data;
  },

  /**
   * لغو سفارش
   * PUT /api/orders/:id/cancel
   */
  cancel: async (id: number | string): Promise<ApiResponse<Order>> => {
    const response = await apiClient.put<ApiResponse<Order>>(
      `/orders/${id}/cancel`
    );
    return response.data;
  },

  /**
   * دریافت وضعیت سفارش
   * GET /api/orders/:id/status
   */
  getStatus: async (
    id: number | string
  ): Promise<ApiResponse<OrderStatusResponse>> => {
    const response = await apiClient.get<ApiResponse<OrderStatusResponse>>(
      `/orders/${id}/status`
    );
    return response.data;
  },

  /**
   * دریافت آمار سفارشات کاربر
   * GET /api/orders/stats/summary
   */
  getStats: async (): Promise<ApiResponse<OrderStats>> => {
    const response = await apiClient.get<ApiResponse<OrderStats>>(
      "/orders/stats/summary"
    );
    return response.data;
  },
};

export type {
  CreateOrderRequest,
  Order,
  OrderStats,
  OrderStatus,
  OrderStatusResponse,
  OrdersFilter,
  PaymentStatus,
} from "../types/orders";

export default ordersApi;
