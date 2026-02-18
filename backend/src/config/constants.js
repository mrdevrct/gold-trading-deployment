// Product Types
const PRODUCT_TYPES = {
  BUY_FARDA: "buy_farda",
  BUY_FULL: "buy_full",
  BUY_HALF: "buy_half",
  BUY_NOW: "buy_now",
  BUY_OLDFULL: "buy_oldfull",
  BUY_OLDHALF: "buy_oldhalf",
  BUY_OLDQUARTER: "buy_oldquarter",
  BUY_PASFARDA: "buy_pasfarda",
  BUY_QUARTER: "buy_quarter",
  SELL_FARDA: "sell_farda",
  SELL_FULL: "sell_full",
  SELL_HALF: "sell_half",
  SELL_NOW: "sell_now",
  SELL_OLDFULL: "sell_oldfull",
  SELL_OLDHALF: "sell_oldhalf",
  SELL_OLDQUARTER: "sell_oldquarter",
  SELL_PASFARDA: "sell_pasfarda",
  SELL_QUARTER: "sell_quarter",
};

// Product Display Names (Persian)
const PRODUCT_NAMES = {
  [PRODUCT_TYPES.BUY_FARDA]: "خرید فردا",
  [PRODUCT_TYPES.BUY_FULL]: "خرید سکه تمام",
  [PRODUCT_TYPES.BUY_HALF]: "خرید نیم سکه",
  [PRODUCT_TYPES.BUY_NOW]: "خرید فوری",
  [PRODUCT_TYPES.BUY_OLDFULL]: "خرید سکه تمام قدیمی",
  [PRODUCT_TYPES.BUY_OLDHALF]: "خرید نیم سکه قدیمی",
  [PRODUCT_TYPES.BUY_OLDQUARTER]: "خرید ربع سکه قدیمی",
  [PRODUCT_TYPES.BUY_PASFARDA]: "خرید پس فردا",
  [PRODUCT_TYPES.BUY_QUARTER]: "خرید ربع سکه",
  [PRODUCT_TYPES.SELL_FARDA]: "فروش فردا",
  [PRODUCT_TYPES.SELL_FULL]: "فروش سکه تمام",
  [PRODUCT_TYPES.SELL_HALF]: "فروش نیم سکه",
  [PRODUCT_TYPES.SELL_NOW]: "فروش فوری",
  [PRODUCT_TYPES.SELL_OLDFULL]: "فروش سکه تمام قدیمی",
  [PRODUCT_TYPES.SELL_OLDHALF]: "فروش نیم سکه قدیمی",
  [PRODUCT_TYPES.SELL_OLDQUARTER]: "فروش ربع سکه قدیمی",
  [PRODUCT_TYPES.SELL_PASFARDA]: "فروش پس فردا",
  [PRODUCT_TYPES.SELL_QUARTER]: "فروش ربع سکه",
};

// Source Websites
const PRICE_SOURCES = {
  SITE1: "site1",
  SITE2: "site2",
  SITE3: "site3",
  SITE4: "site4",
  SITE5: "site5",
};

// Order Status
const ORDER_STATUS = {
  PENDING: "pending",
  PROCESSING: "processing",
  COMPLETED: "completed",
  FAILED: "failed",
  CANCELLED: "cancelled",
  EXPIRED: "expired",
};

// Payment Status
const PAYMENT_STATUS = {
  PENDING: "pending",
  PAID: "paid",
  FAILED: "failed",
  REFUNDED: "refunded",
};

// Payment Methods
const PAYMENT_METHODS = {
  OFFLINE: "offline",
  ONLINE: "online",
  SETTLE_LATER: "settle_later",
};

// Order Status Messages (Persian)
const ORDER_STATUS_MESSAGES = {
  [ORDER_STATUS.PENDING]: "در انتظار پردازش",
  [ORDER_STATUS.PROCESSING]: "در حال پردازش",
  [ORDER_STATUS.COMPLETED]: "تکمیل شده",
  [ORDER_STATUS.FAILED]: "ناموفق",
  [ORDER_STATUS.CANCELLED]: "لغو شده",
  [ORDER_STATUS.EXPIRED]: "منقضی شده",
};

// VIP Tiers
const VIP_TIERS = {
  BRONZE: "bronze",
  SILVER: "silver",
  GOLD: "gold",
  PLATINUM: "platinum",
  DIAMOND: "diamond",
};

// VIP Requirements (example thresholds)
const VIP_REQUIREMENTS = {
  [VIP_TIERS.BRONZE]: {
    min_volume: 100000000, // 100 million Tomans
    min_transactions: 10,
    discount: 0.001, // 0.1%
  },
  [VIP_TIERS.SILVER]: {
    min_volume: 500000000, // 500 million
    min_transactions: 50,
    discount: 0.003, // 0.3%
  },
  [VIP_TIERS.GOLD]: {
    min_volume: 2000000000, // 2 billion
    min_transactions: 200,
    discount: 0.005, // 0.5%
  },
  [VIP_TIERS.PLATINUM]: {
    min_volume: 10000000000, // 10 billion
    min_transactions: 1000,
    discount: 0.008, // 0.8%
  },
  [VIP_TIERS.DIAMOND]: {
    min_volume: 50000000000, // 50 billion
    min_transactions: 5000,
    discount: 0.01, // 1%
  },
};

// User Roles
const USER_ROLES = {
  USER: "user",
  VIP: "vip",
  ADMIN: "admin",
  SUPER_ADMIN: "super_admin",
};

// WebSocket Events
const WS_EVENTS = {
  // Extension → Backend
  EXTENSION_HANDSHAKE: "extension_handshake",
  PRICE_UPDATE: "price_update",
  ORDER_STATUS_UPDATE: "order_status_update",

  // Backend → Extension
  ORDER_EXECUTE: "order_execute",
  PRICE_UPDATE_ACK: "price_update_ack",

  // Backend → Frontend
  ORDER_CREATED: "order_created",
  NOTIFICATION: "notification",
  PRICE_CHANGED: "price_changed",
  PRICE_BATCH_CHANGED: "price_batch_changed",
  ORDER_UPDATED: "order_updated",
  USER_CREATED: "user_created",
  USER_UPDATED: "user_updated",
  RATE_LIMIT_BANNED: "rate_limit_banned",
  TRADING_STATUS_CHANGED: "trading_status_changed",
  GLOBAL_TRADING_STATUS_CHANGED: "global_trading_status_changed",
  PRODUCT_TRADING_STATUS_CHANGED: "product_trading_status_changed",

  // General
  HEARTBEAT: "heartbeat",
  ERROR: "error",
  DISCONNECT: "disconnect",
};

// Notification Types
const NOTIFICATION_TYPES = {
  PRICE_CHANGED: "price_changed",
  ORDER_CREATED: "order_created",
  ORDER_COMPLETED: "order_completed",
  ORDER_FAILED: "order_failed",
  PAYMENT_RECEIVED: "payment_received",
  VIP_UPGRADE: "vip_upgrade",
  SYSTEM_ALERT: "system_alert",
  USER_CREATED: "user_created",
  USER_UPDATED: "user_updated",
  RATE_LIMIT_BANNED: "rate_limit_banned",
};

// API Response Codes
const RESPONSE_CODES = {
  SUCCESS: 200,
  CREATED: 201,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMIT: 429,
  SERVER_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
};

// Error Messages
const ERROR_MESSAGES = {
  // Authentication
  INVALID_CREDENTIALS: "نام کاربری یا رمز عبور اشتباه است",
  TOKEN_EXPIRED: "توکن منقضی شده است",
  TOKEN_INVALID: "توکن نامعتبر است",
  UNAUTHORIZED: "دسترسی غیرمجاز",

  // CSRF
  CSRF_MISSING: "توکن CSRF موجود نیست",
  CSRF_INVALID: "توکن CSRF نامعتبر است",
  CSRF_EXPIRED: "توکن CSRF منقضی شده است",

  // Extension
  EXTENSION_NOT_FOUND: "اکستنشن یافت نشد",
  EXTENSION_INACTIVE: "اکستنشن غیرفعال است",
  INVALID_SIGNATURE: "امضای نامعتبر",
  TIMESTAMP_EXPIRED: "تایم استمپ منقضی شده",
  NONCE_USED: "نانس قبلاً استفاده شده",

  // Orders
  ORDER_NOT_FOUND: "سفارش یافت نشد",
  ORDER_LIMIT_EXCEEDED: "محدودیت سفارش تجاوز کرده است",
  INSUFFICIENT_BALANCE: "موجودی کافی نیست",
  PRICE_EXPIRED: "قیمت منقضی شده است",

  // Prices
  PRICE_NOT_AVAILABLE: "قیمت در دسترس نیست",
  INVALID_PRODUCT_TYPE: "نوع محصول نامعتبر است",

  // General
  VALIDATION_ERROR: "خطای اعتبارسنجی",
  SERVER_ERROR: "خطای سرور",
  SERVICE_UNAVAILABLE: "سرویس در دسترس نیست",
  RATE_LIMIT_EXCEEDED: "محدودیت درخواست تجاوز کرده است",
};

// Timeouts and Intervals
const TIMEOUTS = {
  PRICE_TTL: 300, // seconds (5 minutes)
  ORDER_EXECUTION_TIMEOUT: 60, // seconds
  EXTENSION_HEARTBEAT: 30, // seconds
  WEBSOCKET_PING_INTERVAL: 25, // seconds
  ORDER_QUEUE_TIMEOUT: 300, // seconds
  CSRF_TOKEN_TTL: 43200, // seconds (12 hours)
  NONCE_TTL: 60, // seconds
  SESSION_TTL: 3600, // seconds (1 hour)
  OTP_TTL: 300, // seconds
  PASSWORD_RESET_TTL: 43200, // seconds (12 hours)
  PAYMENT_REFERENCE_TTL: 86400, // seconds (1 day)
  PRICE_BATCH_WINDOW_MS: 75, // debounce window for batching bursts
  PRICE_BATCH_THRESHOLD: 5, // number of products to trigger batch payload
};

// System Fees (configurable via admin)
const DEFAULT_FEES = {
  SYSTEM_FEE: 0.005, // 0.5%
  USER_FEE: 0.002, // 0.2%
  VIP_DISCOUNT: 0.001, // 0.1%
  TAX_PERCENT: 0, // default 0% tax
};

// Purchase Limits
const PURCHASE_LIMITS = {
  DEFAULT_DAILY_LIMIT: 100000000, // 100 million Tomans
  DEFAULT_TRANSACTION_LIMIT: 50000000, // 50 million Tomans
  VIP_MULTIPLIER: 5, // VIP users get 5x limit
};

// Pagination
const PAGINATION = {
  DEFAULT_PAGE: 1,
  DEFAULT_LIMIT: 20,
  MAX_LIMIT: 100,
};

// Redis Channels
const REDIS_CHANNELS = {
  PRICE_UPDATE: "channel:price_update",
  ORDER_CREATED: "channel:order_created",
  NOTIFICATION: "channel:notification",
};

// Log Levels
const LOG_LEVELS = {
  ERROR: "error",
  WARN: "warn",
  INFO: "info",
  DEBUG: "debug",
};

module.exports = {
  PRODUCT_TYPES,
  PRODUCT_NAMES,
  PRICE_SOURCES,
  ORDER_STATUS,
  PAYMENT_STATUS,
  ORDER_STATUS_MESSAGES,
  VIP_TIERS,
  VIP_REQUIREMENTS,
  USER_ROLES,
  WS_EVENTS,
  NOTIFICATION_TYPES,
  RESPONSE_CODES,
  ERROR_MESSAGES,
  TIMEOUTS,
  DEFAULT_FEES,
  PURCHASE_LIMITS,
  PAGINATION,
  REDIS_CHANNELS,
  LOG_LEVELS,
  PAYMENT_METHODS,
};
