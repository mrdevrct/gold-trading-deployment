/**
 * تنظیمات اصلی اپلیکیشن
 * تمام متغیرهای محیطی و تنظیمات از اینجا خوانده می‌شوند
 */

// مسیر پراکسی Next برای API (برای CORS/امنیت)
const defaultAppUrl =
  process.env.NEXT_PUBLIC_APP_URL ||
  (process.env.NODE_ENV === "production" ? "https://faghihigold.ir" : "http://localhost:3000");
const proxyBasePath = "/api";

const normalizeApiBaseUrl = (value: string): string => {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (trimmed === proxyBasePath) return proxyBasePath;
  if (trimmed.startsWith("/")) return trimmed;
  return trimmed.replace(/\/+$/, "").endsWith("/api")
    ? trimmed.replace(/\/+$/, "")
    : `${trimmed.replace(/\/+$/, "")}/api`;
};

const apiBaseUrlOverride = normalizeApiBaseUrl(
  process.env.NEXT_PUBLIC_API_PROXY_URL ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    ""
);

const serverApiBaseUrl = (() => {
  if (typeof window !== "undefined") return "";

  const backendBase = normalizeApiBaseUrl(
    process.env.BACKEND_URL || process.env.NEXT_PUBLIC_BACKEND_URL || ""
  );
  if (backendBase) return backendBase;

  if (apiBaseUrlOverride.startsWith("/")) {
    return `${defaultAppUrl}${apiBaseUrlOverride}`;
  }

  return apiBaseUrlOverride;
})();

const proxyBaseUrl =
  typeof window !== "undefined"
    ? apiBaseUrlOverride || proxyBasePath
    : serverApiBaseUrl || `${defaultAppUrl}${proxyBasePath}`;

const resolveWsUrl = (): string => {
  const raw = process.env.NEXT_PUBLIC_WS_URL?.trim();
  if (raw) return raw;

  const port = process.env.NEXT_PUBLIC_BACKEND_PORT || "8081";

  if (typeof window !== "undefined") {
    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    return `${protocol}://${window.location.hostname}:${port}`;
  }

  return `ws://localhost:${port}`;
};

export const config = {
  // اطلاعات اپلیکیشن
  app: {
    name: process.env.NEXT_PUBLIC_APP_NAME || "فروشگاه طلا فقیهی",
    version: process.env.NEXT_PUBLIC_APP_VERSION || "1.0.0",
    description:
      process.env.NEXT_PUBLIC_APP_DESCRIPTION || "فروشگاه طلا فقیهی — انواع طلا، سکه و جواهرات با ضمانت کیفیت و ارسال امن.",
  },

  // تنظیمات مرتبط با SEO و نمایش در شبکه‌های اجتماعی
  seo: {
    siteUrl: process.env.NEXT_PUBLIC_APP_URL || "https://faghihigold.ir",
    defaultTitle: process.env.NEXT_PUBLIC_SEO_TITLE || "فروشگاه طلا فقیهی",
    defaultDescription:
      process.env.NEXT_PUBLIC_SEO_DESCRIPTION || "فروشگاه طلا فقیهی — انواع طلا، سکه و جواهرات با ضمانت کیفیت و ارسال امن.",
    defaultImage: process.env.NEXT_PUBLIC_SEO_IMAGE || "/images/og-image.jpg",
    logo: process.env.NEXT_PUBLIC_LOGO || "/images/logo.png",
    locale: "fa_IR",
    phone: process.env.NEXT_PUBLIC_PHONE || "+98-21-12345678",
    address: {
      street: process.env.NEXT_PUBLIC_STREET || "",
      city: process.env.NEXT_PUBLIC_CITY || "",
      postalCode: process.env.NEXT_PUBLIC_POSTAL_CODE || "",
      country: "IR",
    },
  },

  // آدرس‌های API
  api: {
    // تمام درخواست‌ها از طریق پراکسی Next (app/api/[...proxy]) ارسال می‌شود
    baseUrl: proxyBaseUrl,
    wsUrl: resolveWsUrl(),
    timeout: 30000, // 30 ثانیه
  },

  // تنظیمات احراز هویت
  auth: {
    accessTokenKey: "access_token",
    refreshTokenKey: "refresh_token",
    userRoleKey: "user_role",
    csrfTokenKey: "csrf_token",
    tokenExpiry: 15 * 60 * 1000, // 15 دقیقه
    refreshTokenExpiry: 7 * 24 * 60 * 60 * 1000, // 7 روز
  },

  // تنظیمات OTP
  otp: {
    length: 6,
    expirySeconds: 300, // 5 دقیقه
    resendDelaySeconds: 60, // 1 دقیقه
  },

  // تنظیمات قیمت
  prices: {
    refreshInterval: 10000, // 10 ثانیه
    stalePriceThreshold: 30000, // 30 ثانیه - بعد از این زمان قیمت کهنه محسوب می‌شود
  },

  // تنظیمات سفارش
  orders: {
    minAmount: 0.1, // حداقل مقدار سفارش (گرم)
    maxAmount: 1000, // حداکثر مقدار سفارش (گرم)
    statusCheckInterval: 5000, // 5 ثانیه
  },

  // تنظیمات UI
  ui: {
    defaultTheme: "light" as "light" | "dark",
    defaultLocale: "fa",
    toastDuration: 4000, // 4 ثانیه
    pageSize: 10, // تعداد آیتم‌ها در هر صفحه
    debounceDelay: 300, // میلی‌ثانیه
  },

  // قابلیت‌ها
  features: {
    notifications: process.env.NEXT_PUBLIC_ENABLE_NOTIFICATIONS === "true",
    darkMode: process.env.NEXT_PUBLIC_ENABLE_DARK_MODE === "true",
    livePrices: process.env.NEXT_PUBLIC_ENABLE_LIVE_PRICES === "true",
  },

  // مسیرها
  routes: {
    home: "/",
    login: "/login",
    register: "/register",
    verifyOtp: "/verify-otp",
    forgotPassword: "/forgot-password",
    resetPassword: "/reset-password",
    dashboard: "/dashboard",
    orders: "/dashboard/orders",
    newOrder: "/dashboard/orders/new",
    prices: "/dashboard/prices",
    profile: "/dashboard/profile",
    notifications: "/dashboard/notifications",
    vip: "/dashboard/vip",
    admin: {
      dashboard: "/dashboard/admin",
      users: "/dashboard/admin/users",
      orders: "/dashboard/admin/orders",
      extensions: "/dashboard/admin/extensions",
      settings: "/dashboard/admin/settings",
      stats: "/dashboard/admin/stats",
    },
  },

  // انواع محصولات
  productTypes: {
    GOLD_18K: { label: "طلای ۱۸ عیار", key: "gold_18k" },
    GOLD_24K: { label: "طلای ۲۴ عیار", key: "gold_24k" },
    COIN_EMAMI: { label: "سکه امامی", key: "coin_emami" },
    COIN_BAHAR: { label: "سکه بهار آزادی", key: "coin_bahar" },
    COIN_HALF: { label: "نیم سکه", key: "coin_half" },
    COIN_QUARTER: { label: "ربع سکه", key: "coin_quarter" },
    COIN_GERAMI: { label: "سکه گرمی", key: "coin_gerami" },
  },

  // وضعیت سفارش
  orderStatus: {
    pending: { label: "در انتظار", color: "warning" },
    processing: { label: "در حال پردازش", color: "info" },
    completed: { label: "تکمیل شده", color: "success" },
    failed: { label: "ناموفق", color: "error" },
    cancelled: { label: "لغو شده", color: "secondary" },
  },

  // نقش‌های کاربری
  userRoles: {
    user: { label: "کاربر عادی", level: 1 },
    vip: { label: "کاربر VIP", level: 2 },
    admin: { label: "ادمین", level: 3 },
    super_admin: { label: "سوپر ادمین", level: 4 },
  },
} as const;

// تایپ‌های مربوط به config
export type ProductType = keyof typeof config.productTypes;
export type OrderStatus = keyof typeof config.orderStatus;
export type UserRole = keyof typeof config.userRoles;
export type Theme = typeof config.ui.defaultTheme;
