const express = require("express");
const router = express.Router();
const authController = require("../controllers/authController");
const {
  validateRegister,
  validateLogin,
  validateLoginWithPhone,
  validateVerifyOTP,
} = require("../utils/validators");
const {
  loginRateLimiter,
  otpRequestRateLimiter,
} = require("../middleware/rateLimiter");
const { authenticateToken, optionalAuth } = require("../middleware/auth");
const { generateCSRFToken } = require("../middleware/csrf");

/**
 * POST /api/auth/register
 * Register new user
 */
router.post("/register", validateRegister, authController.register);

/**
 * POST /api/auth/login
 * User login
 */
router.post(
  "/login",
  validateLogin,
  loginRateLimiter,
  authController.login
);

/**
 * POST /api/auth/login-phone
 * Phone number login (OTP)
 */
router.post(
  "/login-phone",
  validateLoginWithPhone,
  otpRequestRateLimiter,
  authController.loginWithPhone
);

/**
 * POST /api/auth/verify-otp
 * Verify OTP for registration/login
 */
router.post("/verify-otp", validateVerifyOTP, authController.verifyOTP);

/**
 * POST /api/auth/logout
 * User logout
 */
router.post("/logout", authController.logout);

/**
 * POST /api/auth/refresh
 * Refresh access token
 */
router.post("/refresh", authController.refreshToken);

/**
 * GET /api/auth/me
 * Get current user info
 */
router.get("/me", authenticateToken, authController.getCurrentUser);

/**
 * GET /api/auth/csrf
 * Get CSRF token
 */
router.get(
  "/csrf",
  authenticateToken,
  generateCSRFToken,
  authController.getCSRFToken
);

/**
 * POST /api/auth/change-password
 * Change user password
 */
router.post(
  "/change-password",
  authenticateToken,
  authController.changePassword
);

/**
 * POST /api/auth/forgot-password
 * Request password reset
 */
router.post("/forgot-password", authController.forgotPassword);

/**
 * POST /api/auth/reset-password
 * Reset password with token
 */
router.post("/reset-password", authController.resetPassword);

/**
 * GET /api/auth/verify-email/:token
 * Verify email address
 */
router.get("/verify-email/:token", authController.verifyEmail);

module.exports = router;
