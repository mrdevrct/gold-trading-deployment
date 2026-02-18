export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface CSRFTokenResponse {
  csrfToken: string;
  expiresIn: number;
}

export interface RefreshResponse {
  accessToken: string;
  expiresIn: number;
}
