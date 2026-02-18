jest.mock("../src/config/database", () => ({
  testConnection: jest.fn(),
  syncDatabase: jest.fn(),
}));

jest.mock("../src/config/redis", () => {
  const readyClient = {
    status: "ready",
    ping: jest.fn(),
    once: jest.fn(),
  };
  return {
    redisClient: readyClient,
    redisPubClient: readyClient,
    redisSubClient: readyClient,
    redisBlockingClient: readyClient,
  };
});

jest.mock("../src/config/swagger", () => ({
  swaggerSpec: {},
  shouldEnableDocs: false,
}));

jest.mock("../src/config/cors", () => ({
  buildCorsOptions: jest.fn(() => ({})),
  getAllowedOrigins: jest.fn(() => ["http://localhost:3000"]),
}));

jest.mock("../src/middleware/errorHandler", () => ({
  errorHandler: jest.fn((err, req, res, next) => next?.()),
  notFoundHandler: jest.fn((req, res, next) => next?.()),
}));

jest.mock("../src/middleware/rateLimiter", () => ({
  apiRateLimiter: jest.fn((req, res, next) => next()),
}));

jest.mock("../src/routes", () => {
  const express = require("express");
  return express.Router();
});

jest.mock("../src/routes/websocket", () => ({
  initializeWebSockets: jest.fn(),
  closeAllWebSockets: jest.fn(),
}));

jest.mock("../src/services/order/orderQueue", () => ({
  startProcessing: jest.fn(),
  stopProcessing: jest.fn(),
}));

jest.mock("../src/services/extension/extensionManager", () => ({
  startCleanupInterval: jest.fn(),
  stopCleanupInterval: jest.fn(),
}));

jest.mock("../src/services/extension/extensionMonitor", () => ({
  start: jest.fn(),
  stop: jest.fn(),
}));

jest.mock("../src/utils/eventLoopMonitor", () => ({
  start: jest.fn(),
  stop: jest.fn(),
}));

jest.mock("../src/utils/logger", () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  logRequest: jest.fn(),
  logResponse: jest.fn(),
}));

const { testConnection } = require("../src/config/database");
const {
  redisClient,
  redisPubClient,
  redisSubClient,
  redisBlockingClient,
} = require("../src/config/redis");
const logger = require("../src/utils/logger");
const { Application } = require("../src/app");

describe("app resilience", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    redisClient.status = "ready";
    redisPubClient.status = "ready";
    redisSubClient.status = "ready";
    redisBlockingClient.status = "ready";
    redisClient.ping.mockResolvedValue("PONG");
  });

  it("does not throw when database initialization fails", async () => {
    const app = new Application();
    testConnection.mockResolvedValue(false);

    await expect(app.initializeDatabase()).resolves.toBeUndefined();
    expect(app.databaseAvailable).toBe(false);
    expect(logger.error).toHaveBeenCalledWith(
      "Database initialization failed",
      expect.any(Object)
    );
  });

  it("does not throw when redis initialization fails", async () => {
    const app = new Application();
    redisClient.ping.mockRejectedValue(new Error("redis down"));

    await expect(app.initializeRedis()).resolves.toBeUndefined();
    expect(app.redisAvailable).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith(
      "⚠️ Running without Redis (cache disabled)"
    );
  });
});
