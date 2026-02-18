const express = require("express");
const router = express.Router();
const adminController = require("../controllers/adminController");
const {
  authenticateToken,
  isAdmin,
  isSuperAdmin,
} = require("../middleware/auth");
const { verifyCSRFToken } = require("../middleware/csrf");
const {
  validateUpdateUserFee,
  validateUpdateSystemSettings,
  validateUpdatePurchaseLimits,
  validatePagination,
  validatePriceHistoryFilters,
  validateUserRole,
  validateTradingFlagUpdate,
  validateStatementQuery,
  validateStatementAdmin,
  validateTradingStatusUpdate,
  validateAdminPagination,
} = require("../utils/validators");
const { apiRateLimiter } = require("../middleware/rateLimiter");

// All admin routes require authentication and admin role
router.use(authenticateToken, isAdmin);

/**
 * GET /api/admin/orders
 * Get all orders (with filters)
 */
router.get(
  "/orders",
  apiRateLimiter,
  validateAdminPagination,
  adminController.getAllOrders
);

/**
 * GET /api/admin/orders/:orderId
 * Get specific order details
 */
router.get("/orders/:orderId", apiRateLimiter, adminController.getOrderDetails);

/**
 * GET /api/admin/users
 * Get all users
 */
router.get(
  "/users",
  apiRateLimiter,
  validatePagination,
  adminController.getAllUsers
);

/**
 * GET /api/admin/users/:userId
 * Get specific user details
 */
router.get("/users/:userId", apiRateLimiter, adminController.getUserDetails);

/**
 * PUT /api/admin/users/:userId/fee
 * Update user fee
 */
router.put(
  "/users/:userId/fee",
  verifyCSRFToken,
  validateUpdateUserFee,
  adminController.updateUserFee
);

/**
 * PUT /api/admin/users/:userId/limits
 * Update user purchase limits
 */
router.put(
  "/users/:userId/limits",
  verifyCSRFToken,
  validateUpdatePurchaseLimits,
  adminController.updateUserLimits
);

/**
 * PUT /api/admin/users/:userId/role
 * Update user role (super admin only)
 */
router.put(
  "/users/:userId/role",
  isSuperAdmin,
  verifyCSRFToken,
  validateUserRole,
  adminController.updateUserRole
);

/**
 * PUT /api/admin/users/:userId/status
 * Activate/Deactivate user
 */
router.put(
  "/users/:userId/status",
  verifyCSRFToken,
  adminController.updateUserStatus
);

/**
 * POST /api/admin/users/:userId/ban
 * Ban user (super admin)
 */
router.post(
  "/users/:userId/ban",
  isSuperAdmin,
  verifyCSRFToken,
  adminController.banUser
);

/**
 * POST /api/admin/users/:userId/unban
 * Unban user (super admin)
 */
router.post(
  "/users/:userId/unban",
  isSuperAdmin,
  verifyCSRFToken,
  adminController.unbanUser
);

/**
 * GET /api/admin/settings
 * Get system settings
 */
router.get("/settings", apiRateLimiter, adminController.getSystemSettings);

/**
 * PUT /api/admin/settings
 * Update system settings
 */
router.put(
  "/settings",
  verifyCSRFToken,
  validateUpdateSystemSettings,
  adminController.updateSystemSettings
);

/**
 * GET /api/admin/extensions
 * Get all extension statuses
 */
router.get("/extensions", apiRateLimiter, adminController.getExtensions);

/**
 * GET /api/admin/extensions/:extId
 * Get specific extension details
 */
router.get(
  "/extensions/:extId",
  apiRateLimiter,
  adminController.getExtensionDetails
);

/**
 * GET /api/admin/extensions/:extId/health
 * Get extension health status
 */
router.get(
  "/extensions/:extId/health",
  apiRateLimiter,
  adminController.getExtensionHealth
);

/**
 * GET /api/admin/monitoring
 * Monitoring dashboard (super admin)
 */
router.get(
  "/monitoring",
  apiRateLimiter,
  isSuperAdmin,
  adminController.getMonitoringDashboard
);

/**
 * DELETE /api/admin/extensions/:extId
 * Unregister extension
 */
router.delete(
  "/extensions/:extId",
  verifyCSRFToken,
  adminController.unregisterExtension
);

/**
 * GET /api/admin/stats/overview
 * Get system statistics overview
 */
router.get("/stats/overview", apiRateLimiter, adminController.getSystemStats);

/**
 * GET /api/admin/stats/orders
 * Get order statistics
 */
router.get("/stats/orders", apiRateLimiter, adminController.getOrderStats);

/**
 * GET /api/admin/stats/revenue
 * Get revenue statistics
 */
router.get("/stats/revenue", apiRateLimiter, adminController.getRevenueStats);

/**
 * GET /api/admin/stats/users
 * Get user statistics
 */
router.get("/stats/users", apiRateLimiter, adminController.getUserStats);

/**
 * GET /api/admin/logs
 * Get system logs (super admin only)
 */
router.get(
  "/logs",
  isSuperAdmin,
  apiRateLimiter,
  adminController.getSystemLogs
);

/**
 * POST /api/admin/cache/clear
 * Clear cache
 */
router.post("/cache/clear", verifyCSRFToken, adminController.clearCache);

/**
 * GET /api/admin/queue/status
 * Get order queue status
 */
router.get("/queue/status", apiRateLimiter, adminController.getQueueStatus);

/**
 * GET /api/admin/queue/items
 * Get order queue items (paginated)
 */
router.get(
  "/queue/items",
  apiRateLimiter,
  validatePagination,
  adminController.getQueueItems
);

/**
 * GET /api/admin/queue/processing
 * Get orders currently being processed (paginated)
 */
router.get(
  "/queue/processing",
  apiRateLimiter,
  validatePagination,
  adminController.getQueueProcessing
);

/**
 * POST /api/admin/queue/clear
 * Clear order queue
 */
router.post(
  "/queue/clear",
  verifyCSRFToken,
  isSuperAdmin,
  adminController.clearQueue
);

/**
 * Rate limit bans (super admin)
 */
router.get(
  "/rate-limit/bans",
  apiRateLimiter,
  isSuperAdmin,
  adminController.getRateLimitBans
);

router.post(
  "/rate-limit/unban",
  verifyCSRFToken,
  isSuperAdmin,
  adminController.unbanIdentifier
);

/**
 * GET /api/admin/prices
 * Get all prices with sources
 */
router.get("/prices", apiRateLimiter, adminController.getAllPricesAdmin);

/**
 * GET /api/admin/prices/history
 * Get paginated price history with optional chart data
 */
router.get(
  "/prices/history",
  apiRateLimiter,
  validatePagination,
  validatePriceHistoryFilters,
  adminController.getPriceHistoryAdmin
);

/**
 * PUT /api/admin/prices/refresh
 * Force refresh prices
 */
router.put("/prices/refresh", verifyCSRFToken, adminController.refreshPrices);

/**
 * GET /api/admin/trading/flags
 * لیست وضعیت دسترس‌پذیری ترید هر محصول
 */
router.get("/trading/flags", apiRateLimiter, adminController.getTradingFlags);

/**
 * PUT /api/admin/trading/flags/:productType
 * تغییر وضعیت دسترس‌پذیری ترید یک محصول
 */
router.put(
  "/trading/flags/:productType",
  verifyCSRFToken,
  validateTradingFlagUpdate,
  adminController.updateTradingFlag
);

/**
 * GET /api/admin/vip/tiers
 * Get VIP tier configuration
 */
router.get("/vip/tiers", apiRateLimiter, adminController.getVIPTiers);

/**
 * PUT /api/admin/vip/tiers
 * Update VIP tier configuration (super admin only)
 */
router.put(
  "/vip/tiers",
  isSuperAdmin,
  verifyCSRFToken,
  adminController.updateVIPTiers
);

/**
 * GET /api/admin/statement/:userId
 * صورتحساب کاربر (ادمین)
 */
router.get(
  "/statement/:userId",
  apiRateLimiter,
  validateStatementAdmin,
  adminController.getUserStatementAdmin
);

/**
 * POST /api/admin/trading/status
 * تغییر وضعیت سراسری بازار (باز/بسته)
 */
router.post(
  "/trading/status",
  verifyCSRFToken,
  validateTradingStatusUpdate,
  adminController.updateTradingStatus
);

module.exports = router;
