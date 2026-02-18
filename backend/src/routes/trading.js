const express = require("express");
const router = express.Router();
const tradingController = require("../controllers/tradingController");
const { apiRateLimiter } = require("../middleware/rateLimiter");

/**
 * GET /api/trading/status
 * وضعیت سراسری بازار
 */
router.get("/status", apiRateLimiter, tradingController.getStatus);

module.exports = router;
