const express = require("express");
const router = express.Router();
const priceController = require("../controllers/priceController");
const {
  authenticateToken,
  optionalAuth,
  isAdmin,
} = require("../middleware/auth");
const { validateProductType } = require("../utils/validators");
const { apiRateLimiter } = require("../middleware/rateLimiter");

/**
 * GET /api/prices
 * Get all current prices
 */
router.get(
  "/",
  authenticateToken,
  apiRateLimiter,
  priceController.getAllPrices
);

/**
 * GET /api/prices/:productType
 * Get price for specific product
 */
router.get(
  "/:productType",
  authenticateToken,
  apiRateLimiter,
  validateProductType,
  priceController.getPrice
);

/**
 * GET /api/prices/:productType/calculate
 * Calculate final price with fees for user
 */
router.get(
  "/:productType/calculate",
  authenticateToken,
  apiRateLimiter,
  validateProductType,
  priceController.calculatePrice
);

/**
 * GET /api/prices/:productType/sources
 * Get prices from all sources
 */
router.get(
  "/:productType/sources",
  authenticateToken,
  priceController.getPricesBySources
);

/**
 * GET /api/prices/:productType/comparison
 * Compare prices across sources
 */
router.get(
  "/:productType/comparison",
  authenticateToken,
  priceController.comparePrices
);

module.exports = router;
