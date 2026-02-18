import apiClient from "../client";
import authApi from "./auth";
import adminApi from "./admin";
import ordersApi from "./orders";
import pricesApi from "./prices";
import userApi from "./user";

export { apiClient, authApi, adminApi, ordersApi, pricesApi, userApi };

export * from "../types";
export * from "./admin";
export * from "./auth";
export * from "./orders";
export * from "./prices";
export * from "./user";

// Default export: تجمیع متدهای متداول چند API
// این ساختار با ایمپورت‌های موجود مانند `import ordersApi from "@/lib/api/endpoints"`
// یا `import authApi from "@/lib/api/endpoints"` سازگار می‌شود، چون همه متدها روی یک آبجکت قرار می‌گیرند.
const endpoints = {
  ...authApi,
  ...ordersApi,
  ...userApi,
  ...adminApi,
  ...pricesApi,
};

export default endpoints;
