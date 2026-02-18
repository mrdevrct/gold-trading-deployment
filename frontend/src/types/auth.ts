// ===========================================
// Auth Types
// ===========================================

export interface User {
  id: number;
  full_name?: string | null;
  username: string;
  phone: string;
  role: UserRole;
  vip_tier: string | number | null;
  vip_discount?: number;
  user_fee?: number;
  daily_limit?: number | null;
  transaction_limit?: number | null;
  is_active: boolean;
  is_verified: boolean;
  is_banned?: boolean;
  ban_reason?: string | null;
  ban_until?: string | number | null;
  last_login_at?: string | null;
  last_login_ip?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type UserRole = "user" | "vip" | "admin" | "super_admin";

export interface LoginRequest {
  username: string;
  password: string;
}

export interface LoginResponse {
  requires_verification: boolean;
  phone?: string;
  is_verified?: boolean;
  user?: User;
}

export interface LoginWithPhoneRequest {
  phone: string;
}

export interface VerifyOTPRequest {
  phone: string;
  code: string;
  purpose: "login" | "register";
}

export interface VerifyOTPResponse {
  user: User;
  accessToken: string;
  refreshToken: string;
  refreshTokenJti?: string;
  expiresIn: number | string;
  csrfToken?: string;
}

export interface RegisterRequest {
  username: string;
  phone: string;
  password: string;
  full_name: string;
}

export interface RegisterResponse {
  user: User;
  requires_verification: boolean;
}

export interface ForgotPasswordRequest {
  identifier: string;
}

export interface ForgotPasswordResponse {
  resetToken: string;
  expiresIn: number;
}

export interface ResetPasswordRequest {
  token: string;
  code: string;
  newPassword: string;
}

export interface RefreshTokenResponse {
  success: boolean;
  data: {
    accessToken: string;
    expiresIn: number;
  };
}

export interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
}
