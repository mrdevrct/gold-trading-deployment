/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * API Client (fetch-based)
 * حفظ ساختار قبلی شامل لاگ، رفرش توکن، retry و هدرهای سفارشی
 */

import { config } from "@/lib/config";

// تایپ خطای API
export interface ApiErrorResponse {
  success: false;
  message: string;
  error?: string;
  errors?: Record<string, string[]>;
}

type HttpMethod = "get" | "post" | "put" | "patch" | "delete" | "head";

// تایپ برای request config با retry
export interface RequestConfigWithRetry {
  url: string;
  method?: HttpMethod;
  headers?: Record<string, string>;
  params?: Record<string, any>;
  data?: any;
  timeout?: number;
  _retry?: boolean;
  _retryCount?: number;
}

export interface ApiClientResponse<T = unknown> {
  data: T;
  status: number;
  headers: Record<string, string>;
  config: RequestConfigWithRetry;
}

export interface ApiClientError<T = ApiErrorResponse> extends Error {
  response?: {
    status: number;
    data?: T;
    headers?: Record<string, string>;
  };
  config?: RequestConfigWithRetry;
  code?: string;
}

// تنظیمات retry
const MAX_RETRY_COUNT = 3;
const RETRY_DELAY = 1000; // میلی‌ثانیه
const DEFAULT_TIMEOUT = config.api.timeout;
const DEFAULT_HEADERS = {
  "Content-Type": "application/json",
  Accept: "application/json",
};

const LOGOUT_BANNED_PATH = "/logout?redirect=/banned";
let banRedirectInProgress = false;

const isAccountBannedMessage = (value: unknown): boolean => {
  if (typeof value !== "string") return false;
  const message = value.trim().toLowerCase();
  return (
    message.includes("این حساب بن شده است") ||
    message.includes("account banned") ||
    message.includes("بن شده")
  );
};

const redirectToBanned = (): void => {
  if (typeof window === "undefined") return;
  if (banRedirectInProgress) return;
  banRedirectInProgress = true;
  window.location.replace(LOGOUT_BANNED_PATH);
};

/**
 * استخراج پیام خطا از response
 */
export function extractErrorMessage(
  error: ApiClientError<ApiErrorResponse>
): string {
  // خطای شبکه
  if (!error.response) {
    if (error.code === "ECONNABORTED") {
      return "زمان درخواست به پایان رسید. لطفاً دوباره تلاش کنید.";
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return "اتصال اینترنت برقرار نیست.";
    }
    return "خطا در برقراری ارتباط با سرور";
  }

  // خطای سرور
  const { status, data } = error.response;

  // پیام از سرور
  if (data?.message) {
    return data.message;
  }

  // خطاهای validation
  if (data?.errors) {
    const firstError = Object.values(data.errors)[0];
    if (Array.isArray(firstError) && firstError.length > 0) {
      return firstError[0];
    }
  }

  // پیام‌های پیش‌فرض بر اساس status code
  switch (status) {
    case 400:
      return "درخواست نامعتبر است.";
    case 401:
      return "لطفاً وارد حساب کاربری خود شوید.";
    case 403:
      return "شما اجازه دسترسی به این بخش را ندارید.";
    case 404:
      return "اطلاعات مورد نظر یافت نشد.";
    case 409:
      return "تداخل در اطلاعات. لطفاً دوباره تلاش کنید.";
    case 422:
      return "اطلاعات ارسالی نامعتبر است.";
    case 429:
      return "تعداد درخواست‌ها بیش از حد مجاز است. لطفاً کمی صبر کنید.";
    case 500:
      return "خطای سرور. لطفاً بعداً تلاش کنید.";
    case 502:
    case 503:
    case 504:
      return "سرور موقتاً در دسترس نیست.";
    default:
      return "خطای ناشناخته رخ داده است.";
  }
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const isRetryableError = (error: ApiClientError): boolean => {
  // خطای شبکه یا قطع اتصال
  if (!error.response) return true;

  // خطاهای سرور که قابل retry هستند
  const retryableStatuses = [408, 500, 502, 503, 504];
  return retryableStatuses.includes(error.response.status);
};

const buildUrl = (path: string): string => {
  if (!path) return config.api.baseUrl;
  if (path.startsWith("http")) return path;
  const needsSlash = !config.api.baseUrl.endsWith("/") && !path.startsWith("/");
  return `${config.api.baseUrl}${needsSlash ? "/" : ""}${path}`;
};

const buildUrlWithParams = (
  path: string,
  params?: Record<string, any>
): string => {
  const base = buildUrl(path);

  if (!params || Object.keys(params).length === 0) {
    return base;
  }

  // Use URL to safely append query params for both absolute and relative URLs
  const url = new URL(
    base,
    typeof window !== "undefined" ? window.location.origin : "http://localhost"
  );

  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    url.searchParams.append(key, String(value));
  });

  return url.toString();
};

const headersToObject = (headers: Headers): Record<string, string> => {
  const result: Record<string, string> = {};
  headers.forEach((value, key) => {
    result[key] = value;
  });
  return result;
};

const parseResponseBody = async (response: Response) => {
  const contentType = response.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }

  try {
    return await response.text();
  } catch {
    return null;
  }
};

const createError = <T = ApiErrorResponse>(
  message: string,
  response?: ApiClientResponse<T>,
  config?: RequestConfigWithRetry,
  code?: string
): ApiClientError<T> => {
  const error: ApiClientError<T> = new Error(message);
  error.response = response
    ? {
        status: response.status,
        data: response.data as T,
        headers: response.headers,
      }
    : undefined;
  error.config = config;
  error.code = code;
  return error;
};

const refreshTokens = async () => {
  const refreshResponse = await fetch(`${config.api.baseUrl}/auth/refresh`, {
    method: "POST",
    credentials: "include",
  });

  const parsed = await parseResponseBody(refreshResponse);

  if (!refreshResponse.ok) {
    throw createError(
      parsed?.message || "خطا در رفرش توکن",
      {
        data: parsed as ApiErrorResponse,
        status: refreshResponse.status,
        headers: headersToObject(refreshResponse.headers),
        config: { url: "/auth/refresh", method: "post" },
      },
      { url: "/auth/refresh", method: "post" }
    );
  }
};

async function handleError<T>(
  error: ApiClientError,
  originalConfig: RequestConfigWithRetry
): Promise<ApiClientResponse<T>> {
  // ==================== Handle 401 - Token Refresh ====================
  if (error.response?.status === 401 && !originalConfig._retry) {
    const retryConfig: RequestConfigWithRetry = {
      ...originalConfig,
      _retry: true,
    };

    try {
      await refreshTokens();
      return request<T>(retryConfig);
    } catch (refreshError) {
      redirectToLogin();
      throw refreshError;
    }
  }

  // ==================== Handle 429 - Rate Limit ====================
  if (error.response?.status === 429) {
    const retryAfterHeader = error.response.headers?.["retry-after"];
    const retryAfterSeconds = retryAfterHeader
      ? parseInt(retryAfterHeader, 10)
      : null;

    if (retryAfterSeconds && Number.isFinite(retryAfterSeconds)) {
      await delay(retryAfterSeconds * 1000);
      return request<T>(originalConfig);
    }
  }

  // ==================== Retry Logic ====================
  if (isRetryableError(error)) {
    const retryCount = originalConfig._retryCount || 0;

    if (retryCount < MAX_RETRY_COUNT) {
      const waitTime = RETRY_DELAY * Math.pow(2, retryCount);

      if (process.env.NODE_ENV === "development") {
        console.log(
          `🔄 Retrying request (${retryCount + 1}/${MAX_RETRY_COUNT}) after ${
            waitTime
          }ms`
        );
      }

      await delay(waitTime);
      return request<T>({
        ...originalConfig,
        _retryCount: retryCount + 1,
      });
    }
  }

  // ==================== Handle 403 - Forbidden ====================
  if (error.response?.status === 403) {
    const message = (error.response.data as ApiErrorResponse | undefined)?.message;
    if (isAccountBannedMessage(message)) {
      redirectToBanned();
    }
  }

  throw error;
}

const normalizeError = (
  err: unknown,
  config: RequestConfigWithRetry
): ApiClientError => {
  if ((err as ApiClientError)?.response || (err as ApiClientError)?.config) {
    return err as ApiClientError;
  }

  if (err instanceof DOMException && err.name === "AbortError") {
    return createError("Request aborted", undefined, config, "ECONNABORTED");
  }

  if (err instanceof Error) {
    return createError(err.message, undefined, config);
  }

  return createError("Unknown error", undefined, config);
};

async function request<T = unknown>(
  requestConfig: RequestConfigWithRetry
): Promise<ApiClientResponse<T>> {
  const method = (requestConfig.method || "get").toLowerCase() as HttpMethod;
  const headers: Record<string, string> = {
    ...DEFAULT_HEADERS,
    ...(requestConfig.headers || {}),
  };

  if (typeof document !== "undefined" && method !== "get") {
    const csrfToken = document.cookie
      .split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith(`${config.auth.csrfTokenKey}=`))
      ?.split("=")?.[1];

    if (csrfToken) {
      headers["X-CSRF-Token"] = decodeURIComponent(csrfToken);
    }
  }

  const finalConfig: RequestConfigWithRetry = {
    ...requestConfig,
    method,
    headers,
    timeout: requestConfig.timeout ?? DEFAULT_TIMEOUT,
  };

  if (process.env.NODE_ENV === "development") {
    console.log(`🚀 API Request: ${method.toUpperCase()} ${requestConfig.url}`);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), finalConfig.timeout);

  const fetchOptions: RequestInit = {
    method: method.toUpperCase(),
    headers,
    credentials: "include",
    signal: controller.signal,
  };

  if (method !== "get" && method !== "head" && requestConfig.data !== undefined) {
    const contentType = headers["Content-Type"] || headers["content-type"];
    if (contentType && contentType.includes("application/json")) {
      fetchOptions.body = JSON.stringify(requestConfig.data);
    } else {
      fetchOptions.body = requestConfig.data as BodyInit;
    }
  }

  const url = buildUrlWithParams(requestConfig.url, requestConfig.params);

  try {
    const res = await fetch(url, fetchOptions);
    clearTimeout(timeoutId);

    const parsedBody = await parseResponseBody(res);
    const response: ApiClientResponse = {
      data: parsedBody,
      status: res.status,
      headers: headersToObject(res.headers),
      config: finalConfig,
    };

    if (!res.ok) {
      throw createError<ApiErrorResponse>(
        (parsedBody as ApiErrorResponse)?.message || res.statusText,
        response as ApiClientResponse<ApiErrorResponse>,
        finalConfig
      );
    }

    if (process.env.NODE_ENV === "development") {
      console.log(`✅ API Response: ${requestConfig.url} - ${res.status}`);
    }

    return response as ApiClientResponse<T>;
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    const normalizedError = normalizeError(err, finalConfig);

    if (process.env.NODE_ENV === "development") {
      console.error(
        `❌ API Error: ${requestConfig.url} - ${
          normalizedError.response?.status || "Network Error"
        }`
      );
    }

    return handleError<T>(normalizedError, finalConfig);
  }
}

/**
 * کلاینت با متدهای مشابه axios
 */
export const apiClient = {
  get: <T = unknown>(
    url: string,
    config?: Omit<RequestConfigWithRetry, "url" | "method">
  ) => request<T>({ ...(config || {}), url, method: "get" }),

  post: <T = unknown>(
    url: string,
    data?: any,
    config?: Omit<RequestConfigWithRetry, "url" | "method" | "data">
  ) => request<T>({ ...(config || {}), url, method: "post", data }),

  put: <T = unknown>(
    url: string,
    data?: any,
    config?: Omit<RequestConfigWithRetry, "url" | "method" | "data">
  ) => request<T>({ ...(config || {}), url, method: "put", data }),

  patch: <T = unknown>(
    url: string,
    data?: any,
    config?: Omit<RequestConfigWithRetry, "url" | "method" | "data">
  ) => request<T>({ ...(config || {}), url, method: "patch", data }),

  delete: <T = unknown>(
    url: string,
    config?: Omit<RequestConfigWithRetry, "url" | "method">
  ) => request<T>({ ...(config || {}), url, method: "delete" }),
};

/**
 * پاک کردن اطلاعات auth
 */
function clearAuthData(): void {
  // بدون ذخیره توکن در localStorage، نیازی به پاکسازی نیست
}

/**
 * ریدایرکت به صفحه لاگین
 */
function redirectToLogin(): void {
  if (typeof window === "undefined") return;

  const currentPath = window.location.pathname;
  const isAuthPage = [
    "/login",
    "/register",
    "/verify-otp",
    "/forgot-password",
    "/reset-password",
  ].includes(currentPath);

  // if (!isAuthPage) {
  //   window.location.href = `/login?redirect=${encodeURIComponent(currentPath)}`;
  // }
}

/**
 * تنظیم توکن‌ها (برای استفاده بعد از login)
 */
export function setAuthTokens(accessToken: string, refreshToken: string): void {
  console.warn("setAuthTokens is no-op; tokens are managed via HttpOnly cookies");
}

/**
 * پاک کردن توکن‌ها (برای logout)
 */
export function clearAuthTokens(): void {
  clearAuthData();
}

/**
 * بررسی آنلاین بودن
 */
export function isOnline(): boolean {
  return typeof navigator !== "undefined" ? navigator.onLine : true;
}

export default apiClient;
