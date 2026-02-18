/**
 * Auth API
 * متدهای مرتبط با احراز هویت
 */

import type { ApiResponse } from "@/types";
import type {
  ForgotPasswordRequest,
  ForgotPasswordResponse,
  LoginRequest,
  LoginResponse,
  LoginWithPhoneRequest,
  RegisterRequest,
  RegisterResponse,
  ResetPasswordRequest,
  User,
  VerifyOTPRequest,
  VerifyOTPResponse,
} from "@/types/auth";

import type {
  ChangePasswordRequest,
  CSRFTokenResponse,
  RefreshResponse,
} from "../types/auth";
import apiClient from "../client";

export const authApi = {
  /**
   * ثبت نام کاربر
   * POST /api/auth/register
   */
  register: async (
    data: RegisterRequest
  ): Promise<ApiResponse<RegisterResponse>> => {
    const response = await apiClient.post<ApiResponse<RegisterResponse>>(
      "/auth/register",
      data
    );
    return response.data;
  },

  /**
   * ورود با نام کاربری/پسورد
   * POST /api/auth/login
   */
  login: async (data: LoginRequest): Promise<ApiResponse<LoginResponse>> => {
    const response = await apiClient.post<ApiResponse<LoginResponse>>(
      "/auth/login",
      data
    );
    return response.data;
  },

  /**
   * ورود با شماره همراه (OTP)
   * POST /api/auth/login-phone
   */
  loginWithPhone: async (
    data: LoginWithPhoneRequest
  ): Promise<ApiResponse<LoginResponse>> => {
    const response = await apiClient.post<ApiResponse<LoginResponse>>(
      "/auth/login-phone",
      data
    );
    return response.data;
  },

  /**
   * تایید OTP برای ورود/ثبت‌نام
   * POST /api/auth/verify-otp
   */
  verifyOTP: async (
    data: VerifyOTPRequest
  ): Promise<ApiResponse<VerifyOTPResponse>> => {
    const response = await apiClient.post<ApiResponse<VerifyOTPResponse>>(
      "/auth/verify-otp",
      data
    );
    return response.data;
  },

  /**
   * خروج کاربر
   * POST /api/auth/logout
   */
  logout: async (): Promise<ApiResponse> => {
    const response = await apiClient.post<ApiResponse>("/auth/logout");
    return response.data;
  },

  /**
   * رفرش توکن
   * POST /api/auth/refresh
   */
  refreshToken: async (
    refreshToken: string
  ): Promise<ApiResponse<RefreshResponse>> => {
    const response = await apiClient.post<ApiResponse<RefreshResponse>>(
      "/auth/refresh",
      { refreshToken }
    );
    return response.data;
  },

  /**
   * اطلاعات کاربر فعلی
   * GET /api/auth/me
   */
  me: async (): Promise<ApiResponse<User>> => {
    const response = await apiClient.get<ApiResponse<User>>("/auth/me");
    return response.data;
  },

  /**
   * دریافت توکن CSRF
   * GET /api/auth/csrf
   */
  getCSRFToken: async (): Promise<ApiResponse<CSRFTokenResponse>> => {
    const response = await apiClient.get<ApiResponse<CSRFTokenResponse>>(
      "/auth/csrf"
    );
    return response.data;
  },

  /**
   * تغییر رمز عبور
   * POST /api/auth/change-password
   */
  changePassword: async (
    data: ChangePasswordRequest
  ): Promise<ApiResponse> => {
    const response = await apiClient.post<ApiResponse>(
      "/auth/change-password",
      data
    );
    return response.data;
  },

  /**
   * درخواست فراموشی رمز
   * POST /api/auth/forgot-password
   */
  forgotPassword: async (
    data: ForgotPasswordRequest
  ): Promise<ApiResponse<ForgotPasswordResponse>> => {
    const response = await apiClient.post<ApiResponse<ForgotPasswordResponse>>(
      "/auth/forgot-password",
      data
    );
    return response.data;
  },

  /**
   * بازیابی رمز عبور با توکن
   * POST /api/auth/reset-password
   */
  resetPassword: async (
    data: ResetPasswordRequest
  ): Promise<ApiResponse> => {
    const response = await apiClient.post<ApiResponse>(
      "/auth/reset-password",
      data
    );
    return response.data;
  },

  /**
   * تایید ایمیل
   * GET /api/auth/verify-email/:token
   */
  verifyEmail: async (token: string): Promise<ApiResponse> => {
    const response = await apiClient.get<ApiResponse>(
      `/auth/verify-email/${token}`
    );
    return response.data;
  },
};

export type { ChangePasswordRequest, CSRFTokenResponse, RefreshResponse } from "../types/auth";

export default authApi;
