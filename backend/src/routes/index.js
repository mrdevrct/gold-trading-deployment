const express = require("express");
const router = express.Router();
const { testConnection } = require("../config/database");
const { redisClient } = require("../config/redis");
const { getWebSocketStats } = require("./websocket");
const eventLoopMonitor = require("../utils/eventLoopMonitor");

// Import route modules
const authRoutes = require("./auth");
const priceRoutes = require("./prices");
const orderRoutes = require("./orders");
const adminRoutes = require("./admin");
const userRoutes = require("./user");
const tradingRoutes = require("./trading");

/**
 * API Routes
 */

// Health check
router.get("/health", (req, res) => {
  res.json({
    success: true,
    message: "API is running",
    timestamp: new Date().toISOString(),
  });
});

// Full health check (DB/Redis/WebSocket)
router.get("/health/full", async (req, res) => {
  try {
    const dbConnected = await testConnection();
    const redisStatus = await redisClient.ping();
    const wsStats = getWebSocketStats();

    res.json({
      success: true,
      data: {
        db: { connected: dbConnected },
        redis: { connected: redisStatus === "PONG" },
        websockets: wsStats,
        runtime: {
          eventLoop: eventLoopMonitor.getSnapshot(),
        },
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Health check failed",
      error: error.message,
    });
  }
});

// API version
router.get("/version", (req, res) => {
  res.json({
    success: true,
    version: process.env.API_VERSION || "1.0.0",
    environment: process.env.NODE_ENV || "development",
  });
});

// Mount route modules
router.use("/auth", authRoutes);
router.use("/prices", priceRoutes);
router.use("/orders", orderRoutes);
router.use("/admin", adminRoutes);
router.use("/user", userRoutes);
router.use("/trading", tradingRoutes);

module.exports = router;
