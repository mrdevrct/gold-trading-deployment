const express = require("express");
const router = express.Router();
const orderController = require("../controllers/orderController");
const { authenticateToken } = require("../middleware/auth");
const { verifyCSRFToken } = require("../middleware/csrf");
const {
  validateCreateOrder,
  validateOrderId,
  validatePagination,
} = require("../utils/validators");
const {
  orderRateLimiter,
  apiRateLimiter,
} = require("../middleware/rateLimiter");

/**
 * POST /api/orders
 * Create new order
 */
router.post(
  "/",
  authenticateToken,
  verifyCSRFToken,
  orderRateLimiter,
  validateCreateOrder,
  orderController.createOrder
);

/**
 * GET /api/orders
 * Get user's orders
 */
router.get(
  "/",
  authenticateToken,
  apiRateLimiter,
  validatePagination,
  orderController.getUserOrders
);

/**
 * GET /api/orders/:orderId
 * Get specific order details
 */
router.get(
  "/:orderId",
  authenticateToken,
  apiRateLimiter,
  validateOrderId,
  orderController.getOrder
);

/**
 * PUT /api/orders/:orderId/cancel
 * Cancel order
 */
router.put(
  "/:orderId/cancel",
  authenticateToken,
  verifyCSRFToken,
  validateOrderId,
  orderController.cancelOrder
);

/**
 * GET /api/orders/:orderId/status
 * Get order status
 */
router.get(
  "/:orderId/status",
  authenticateToken,
  apiRateLimiter,
  validateOrderId,
  orderController.getOrderStatus
);

/**
 * GET /api/orders/stats/summary
 * Get user's order statistics
 */
router.get("/stats/summary", authenticateToken, orderController.getUserStats);

module.exports = router;
