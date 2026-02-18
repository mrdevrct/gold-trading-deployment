/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Admin API Barrel
 * این فایل فقط برای اکسپورت منظم توابع و تایپ‌های ادمین استفاده می‌شود
 * تا ایمپورت‌ها بتوانند از مسیر '@/lib/api/admin' استفاده کنند.
 */

import { adminApi } from "./endpoints/admin";

export type {
  AdminUser,
  AdminUsersFilter,
  AdminOrdersFilter,
  UpdateUserRequest,
  AdminStats,
  SystemSetting,
  Extension,
  ExtensionHealth,
  VIPTierConfig,
  QueueStatus,
  QueueItem,
  QueueItemsResponse,
  QueueProcessingItem,
  QueueProcessingResponse,
  TradingFlag,
  TradingStatus,
  AdminLog,
  StatementItem,
  StatementResponse,
  AdminBestPrice,
  AdminPriceSource,
  AdminPriceRow,
  PriceHistoryEntry,
  PriceHistoryResponse,
  MonitoringSnapshot,
} from "./types/admin";

export { adminApi };

export default adminApi;


