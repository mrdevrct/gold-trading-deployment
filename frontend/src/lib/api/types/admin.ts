/* eslint-disable @typescript-eslint/no-explicit-any */
import type { OrdersFilter, OrderStatus } from "./orders";
import type { UserProfile } from "./user";

export interface AdminUser extends UserProfile {
  orders_count: number;
  total_purchase: number;
  daily_limit: number;
}

export interface AdminUsersFilter {
  role?: string;
  is_active?: boolean;
  is_verified?: boolean;
  search?: string;
  page?: number;
  limit?: number;
  sort_by?: string;
  sort_order?: "asc" | "desc";
}

export interface UpdateUserRequest {
  full_name?: string;
  role?: string;
  vip_tier?: number;
  vip_discount?: number;
  user_fee?: number;
  daily_purchase_limit?: number;
  transaction_limit?: number;
  is_active?: boolean;
  is_verified?: boolean;
}

export interface UpdateUserFeeRequest {
  user_fee: number;
}

export interface UpdateUserLimitsRequest {
  daily_purchase_limit?: number | null;
  transaction_limit?: number | null;
}

export interface UpdateUserRoleRequest {
  role: string;
}

export interface UpdateUserStatusRequest {
  is_active: boolean;
}

export interface BanUserRequest {
  reason?: string;
  durationMinutes?: number;
}

export interface AdminOrdersFilter extends OrdersFilter {
  user_id?: number;
  order_number?: string;
}

export interface AdminStats {
  users: {
    total: number;
    active: number;
    vip: number;
  };
  orders: {
    total_orders: number;
    status_breakdown: Record<OrderStatus | string, number>;
    total_volume: number;
    average_order: number;
  };
  extensions?: {
    total: number;
    active?: number;
  };
}

export interface SystemSetting {
  key: string;
  value: string | number | boolean;
  type: "string" | "number" | "boolean" | "json";
  description?: string;
}

export interface Extension {
  extId: string;
  registeredAt: number;
  lastActivity: number;
  status: "active" | "inactive" | "stale" | "offline";
  metadata?: Record<string, unknown>;
}

export interface ExtensionHealth {
  healthy: boolean;
  status: "online" | "stale" | "offline" | "error";
  lastActivity?: number;
  timeSinceActivity?: number;
}

export interface VIPTierConfig {
  tier: number;
  name: string;
  min_orders: number;
  min_amount: number;
  discount_percent: number;
  benefits: string[];
  is_active: boolean;
}

export interface QueueStatus {
  isProcessing: boolean;
  queueLength: number;
  activeExtensions: number;
}

export interface QueueItem {
  order_id: string;
  user_id: number;
  full_name?: string | null;
  product_type: string;
  amount: number;
  total_price: number;
  website?: string;
  queued_at: number;
}

export interface QueueItemsResponse {
  items: QueueItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface QueueProcessingItem extends QueueItem {
  extensionId?: string;
  startedAt?: number;
}

export interface QueueProcessingResponse {
  items: QueueProcessingItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface TradingFlag {
  product_type: string;
  is_enabled: boolean;
  reason?: string | null;
  updated_by?: number | null;
  updated_at?: string | null;
  created_at?: string | null;
}

export interface TradingStatus {
  isOpen: boolean;
  changedAt: string;
  nextOpenAt: string | null;
}

export interface AdminLog {
  id?: string | number;
  timestamp: string;
  level: "error" | "warn" | "info" | "debug";
  message: string;
  meta?: Record<string, unknown>;
}

export interface StatementItem {
  id?: string | number;
  type?: string;
  amount?: number;
  balance?: number;
  description?: string;
  created_at: string;
  [key: string]: unknown;
}

export interface StatementResponse {
  items: StatementItem[];
  pagination?: {
    page: number;
    pageSize: number;
    total: number;
    totalPages?: number;
  };
  summary?: Record<string, unknown>;
}

export interface AdminBestPrice {
  source: string;
  value: number;
  raw?: unknown;
  timestamp?: string;
  updatedAt?: number;
  isAvailable?: boolean;
  tradingOpen?: boolean;
  tradingOpenGlobal?: boolean;
}

export interface AdminPriceSource {
  id?: string | number;
  product_type?: string;
  source: string;
  value: number | string;
  is_best_price?: boolean;
  raw_data?: string | Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
  scraped_at?: string;
  created_at?: string;
}

export interface AdminPriceRow {
  best_price: AdminBestPrice | null;
  isAvailable?: boolean;
  value?: number;
  source?: string;
  timestamp?: string;
  sources?: AdminPriceSource[];
}

export interface PriceHistoryEntry {
  id?: number | string;
  product_type: string;
  source: string;
  value: number;
  is_best_price: boolean;
  raw_data?: string | Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
  scraped_at: string;
  created_at: string;
}

export interface PriceHistoryResponse {
  items: PriceHistoryEntry[];
  chart?: PriceHistoryEntry[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface MonitoringSnapshot {
  timestamp: string;
  trading?: Record<string, unknown>;
  users: {
    total: number;
    active: number;
    inactive: number;
    vip: number;
    admins: number;
    verified: number;
  };
  orders: {
    total: number;
    pending: number;
    processing: number;
    completed: number;
    failed: number;
    cancelled: number;
  };
  queue: {
    pending: number;
  };
  extensions: {
    total: number;
    online: number;
    stale: number;
    offline: number;
    items?: Array<{
      extId?: string;
      health?: { status?: string; healthy?: boolean; lastActivity?: number; timeSinceActivity?: number };
      info?: Record<string, unknown>;
    }>;
  };
  observability?: {
    enabled?: boolean;
    flushIntervalMs?: number;
    thresholds?: Record<string, number>;
    lastFlush?: {
      ts?: string;
      counters?: Record<string, number>;
      histograms?: Record<
        string,
        {
          count: number;
          avg: number;
          min: number;
          max: number;
        }
      >;
      alerts?: Array<{
        key: string;
        severity: string;
        value: number;
        threshold: number;
        message: string;
      }>;
    };
    current?: {
      ts?: string;
      counters?: Record<string, number>;
      histograms?: Record<
        string,
        {
          count: number;
          avg: number;
          min: number;
          max: number;
        }
      >;
    };
  };
  recentOrders?: any[];
  recentUsers?: any[];
}
