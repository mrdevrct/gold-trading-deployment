const express = require("express");
const request = require("supertest");

jest.mock("../../src/config/database", () => ({
  testConnection: jest.fn(),
}));

jest.mock("../../src/config/redis", () => ({
  redisClient: {
    ping: jest.fn(),
  },
}));

jest.mock("../../src/routes/websocket", () => ({
  getWebSocketStats: jest.fn(),
}));

jest.mock("../../src/utils/eventLoopMonitor", () => ({
  getSnapshot: jest.fn(),
}));

// Avoid loading heavy real route dependencies in this focused route test.
jest.mock("../../src/routes/auth", () => {
  const mockExpress = require("express");
  return mockExpress.Router();
});
jest.mock("../../src/routes/prices", () => {
  const mockExpress = require("express");
  return mockExpress.Router();
});
jest.mock("../../src/routes/orders", () => {
  const mockExpress = require("express");
  return mockExpress.Router();
});
jest.mock("../../src/routes/admin", () => {
  const mockExpress = require("express");
  return mockExpress.Router();
});
jest.mock("../../src/routes/user", () => {
  const mockExpress = require("express");
  return mockExpress.Router();
});
jest.mock("../../src/routes/trading", () => {
  const mockExpress = require("express");
  return mockExpress.Router();
});

const { testConnection } = require("../../src/config/database");
const { redisClient } = require("../../src/config/redis");
const { getWebSocketStats } = require("../../src/routes/websocket");
const eventLoopMonitor = require("../../src/utils/eventLoopMonitor");
const routes = require("../../src/routes/index");

describe("route-level health endpoints", () => {
  let app;

  beforeEach(() => {
    jest.clearAllMocks();
    app = express();
    app.use(express.json());
    app.use("/api", routes);
  });

  it("GET /api/health/full includes runtime event loop snapshot", async () => {
    testConnection.mockResolvedValue(true);
    redisClient.ping.mockResolvedValue("PONG");
    getWebSocketStats.mockReturnValue({
      priceSocket: { connections: 1, extensions: ["ext-1"] },
    });
    eventLoopMonitor.getSnapshot.mockReturnValue({
      enabled: true,
      running: true,
      lastSample: { maxMs: 12.3 },
    });

    const res = await request(app).get("/api/health/full");

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.redis.connected).toBe(true);
    expect(res.body.data.runtime.eventLoop).toEqual(
      expect.objectContaining({
        enabled: true,
        running: true,
      })
    );
    expect(eventLoopMonitor.getSnapshot).toHaveBeenCalledTimes(1);
  });
});
