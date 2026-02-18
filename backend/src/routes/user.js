const express = require("express");
const router = express.Router();
const userController = require("../controllers/userController");
const { authenticateToken } = require("../middleware/auth");
const { verifyCSRFToken } = require("../middleware/csrf");
const { apiRateLimiter } = require("../middleware/rateLimiter");
const { validateStatementQuery } = require("../utils/validators");

/**
 * GET /api/user/profile
 * Get user profile
 */
router.get(
  "/profile",
  authenticateToken,
  apiRateLimiter,
  userController.getProfile
);

/**
 * PUT /api/user/profile
 * Update user profile
 */
router.put(
  "/profile",
  authenticateToken,
  verifyCSRFToken,
  userController.updateProfile
);

/**
 * GET /api/user/vip-status
 * Get VIP status and progress
 */
router.get(
  "/vip-status",
  authenticateToken,
  apiRateLimiter,
  userController.getVIPStatus
);

/**
 * GET /api/user/vip-progress
 * Get progress to next VIP tier
 */
router.get(
  "/vip-progress",
  authenticateToken,
  apiRateLimiter,
  userController.getVIPProgress
);

/**
 * GET /api/user/statistics
 * Get user statistics
 */
router.get(
  "/statistics",
  authenticateToken,
  apiRateLimiter,
  userController.getStatistics
);

/**
 * GET /api/user/limits
 * Get user purchase limits
 */
router.get(
  "/limits",
  authenticateToken,
  apiRateLimiter,
  userController.getPurchaseLimits
);

/**
 * GET /api/user/orders/recent
 * Get recent orders
 */
router.get(
  "/orders/recent",
  authenticateToken,
  apiRateLimiter,
  userController.getRecentOrders
);

/**
 * GET /api/user/notifications
 * Get user notifications
 */
router.get(
  "/notifications",
  authenticateToken,
  apiRateLimiter,
  userController.getNotifications
);

/**
 * PUT /api/user/notifications/:notificationId/read
 * Mark notification as read
 */
router.put(
  "/notifications/:notificationId/read",
  authenticateToken,
  verifyCSRFToken,
  userController.markNotificationAsRead
);

/**
 * DELETE /api/user/notifications/:notificationId
 * Delete notification
 */
router.delete(
  "/notifications/:notificationId",
  authenticateToken,
  verifyCSRFToken,
  userController.deleteNotification
);

/**
 * GET /api/user/activity
 * Get user activity log
 */
router.get(
  "/activity",
  authenticateToken,
  apiRateLimiter,
  userController.getActivityLog
);

/**
 * GET /api/user/statement
 * دریافت صورتحساب کاربر
 */
router.get(
  "/statement",
  authenticateToken,
  apiRateLimiter,
  validateStatementQuery,
  userController.getStatement
);

module.exports = router;
