const express = require("express");
const request = require("supertest");

jest.mock("../../src/utils/logger", () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  logError: jest.fn(),
}));

jest.mock("../../src/middleware/auth", () => ({
  authenticateToken: (req, _res, next) => {
    req.user = {
      id: Number(req.headers["x-user-id"] || 999),
      role: req.headers["x-role"] || "admin",
    };
    next();
  },
  isAdmin: (req, res, next) => {
    if (["admin", "super_admin"].includes(req.user?.role)) return next();
    return res.status(403).json({ success: false, message: "forbidden" });
  },
  isSuperAdmin: (req, res, next) => {
    if (req.user?.role === "super_admin") return next();
    return res.status(403).json({ success: false, message: "forbidden" });
  },
}));

jest.mock("../../src/middleware/csrf", () => ({
  verifyCSRFToken: (_req, _res, next) => next(),
}));

jest.mock("../../src/middleware/rateLimiter", () => ({
  apiRateLimiter: (_req, _res, next) => next(),
  checkBan: jest.fn(),
  banIdentifier: jest.fn(),
  unbanIdentifier: jest.fn(),
}));

jest.mock("../../src/utils/validators", () => {
  const pass = (_req, _res, next) => next();
  return {
    validateUpdateUserFee: [pass],
    validateUpdateSystemSettings: [pass],
    validateUpdatePurchaseLimits: [pass],
    validatePagination: [pass],
    validatePriceHistoryFilters: [pass],
    validateUserRole: [pass],
    validateTradingFlagUpdate: [pass],
    validateStatementQuery: [pass],
    validateStatementAdmin: [pass],
    validateTradingStatusUpdate: [pass],
    validateAdminPagination: [pass],
  };
});

jest.mock("../../src/services/order/orderProcessor", () => ({
  getAllOrders: jest.fn(),
  getOrder: jest.fn(),
  getUserOrderStats: jest.fn(),
}));

jest.mock("../../src/services/order/orderQueue", () => ({
  getQueueLength: jest.fn(),
}));

jest.mock("../../src/services/pricing/priceCache", () => ({
  getAllPrices: jest.fn(),
}));

jest.mock("../../src/services/pricing/tradingAvailabilityService", () => ({
  getFlagsDetailed: jest.fn(),
  setFlag: jest.fn(),
}));

jest.mock("../../src/services/statement/statementService", () => ({
  getUserStatement: jest.fn(),
}));

jest.mock("../../src/services/trading/tradingStatusService", () => ({
  getStatus: jest.fn(),
  setStatus: jest.fn(),
  defaultStatus: jest.fn(() => ({ isOpen: true })),
}));

jest.mock("../../src/services/vip/vipManager", () => ({
  updateUserVIP: jest.fn(),
}));

jest.mock("../../src/services/extension/extensionManager", () => ({
  getActiveExtensions: jest.fn(),
  getAllExtensionsHealth: jest.fn(),
}));

jest.mock("../../src/services/websocket/notificationSocket", () => ({
  broadcast: jest.fn(),
  sendNotification: jest.fn(() => Promise.resolve(true)),
}));

jest.mock("../../src/config/security", () => ({
  SECURITY_CONFIG: {
    USER_BAN: {
      ENABLED: true,
    },
  },
}));

jest.mock("../../src/config/redis", () => ({
  redisOps: {
    get: jest.fn(),
    setex: jest.fn(),
    del: jest.fn(),
    lrange: jest.fn(),
    llen: jest.fn(),
    smembers: jest.fn(),
  },
  REDIS_KEYS: {
    ORDER_QUEUE: "order:queue",
    ORDER_PROCESSING: (orderId) => `order:processing:${orderId}`,
  },
}));

jest.mock("../../src/models", () => ({
  User: {
    findByPk: jest.fn(),
    findAndCountAll: jest.fn(),
  },
  Order: {
    count: jest.fn(),
    findAll: jest.fn(),
  },
  SystemSetting: {
    findAll: jest.fn(),
    set: jest.fn(),
  },
  VIPConfig: {
    getActiveConfigs: jest.fn(),
    findOrCreate: jest.fn(),
  },
  Price: {
    getPriceHistoryPaginated: jest.fn(),
  },
}));

const adminRoutes = require("../../src/routes/admin");
const { User, SystemSetting } = require("../../src/models");
const tradingStatusService = require("../../src/services/trading/tradingStatusService");
const tradingAvailabilityService = require("../../src/services/pricing/tradingAvailabilityService");
const {
  banIdentifier,
  unbanIdentifier,
} = require("../../src/middleware/rateLimiter");

const makeUser = (overrides = {}) => ({
  id: 10,
  username: "user10",
  full_name: "User Ten",
  role: "user",
  is_active: true,
  user_fee: 0.005,
  daily_limit: 100000000,
  transaction_limit: 50000000,
  save: jest.fn().mockResolvedValue(true),
  toJSON: jest.fn(function toJSON() {
    return {
      id: this.id,
      username: this.username,
      full_name: this.full_name,
      role: this.role,
      is_active: this.is_active,
      user_fee: this.user_fee,
      daily_limit: this.daily_limit,
      transaction_limit: this.transaction_limit,
    };
  }),
  ...overrides,
});

describe("route-level admin controller", () => {
  let app;

  beforeEach(() => {
    jest.clearAllMocks();
    app = express();
    app.use(express.json());
    app.use("/api/admin", adminRoutes);
  });

  it("blocks non-admin users at router level", async () => {
    const res = await request(app)
      .get("/api/admin/settings")
      .set("x-role", "user");

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it("PUT /api/admin/users/:userId/fee updates user fee", async () => {
    const user = makeUser({ id: 25, user_fee: 0.002 });
    User.findByPk.mockResolvedValue(user);

    const res = await request(app)
      .put("/api/admin/users/25/fee")
      .set("x-role", "admin")
      .send({ user_fee: 0.01 });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(user.user_fee).toBe(0.01);
    expect(user.save).toHaveBeenCalled();
  });

  it("PUT /api/admin/users/:userId/fee returns 404 when user is missing", async () => {
    User.findByPk.mockResolvedValue(null);

    const res = await request(app)
      .put("/api/admin/users/404/fee")
      .set("x-role", "admin")
      .send({ user_fee: 0.01 });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  it("PUT /api/admin/users/:userId/limits updates daily and transaction limits", async () => {
    const user = makeUser({ id: 22 });
    User.findByPk.mockResolvedValue(user);

    const res = await request(app)
      .put("/api/admin/users/22/limits")
      .set("x-role", "admin")
      .send({ daily_limit: 123000000, transaction_limit: 78000000 });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(user.daily_limit).toBe(123000000);
    expect(user.transaction_limit).toBe(78000000);
  });

  it("PUT /api/admin/users/:userId/role requires super admin", async () => {
    const res = await request(app)
      .put("/api/admin/users/22/role")
      .set("x-role", "admin")
      .send({ role: "vip" });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it("PUT /api/admin/users/:userId/role updates role for super admin", async () => {
    const user = makeUser({ id: 22, role: "user" });
    User.findByPk.mockResolvedValue(user);

    const res = await request(app)
      .put("/api/admin/users/22/role")
      .set("x-role", "super_admin")
      .send({ role: "vip" });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(user.role).toBe("vip");
    expect(user.save).toHaveBeenCalled();
  });

  it("POST /api/admin/users/:userId/ban bans user for super admin", async () => {
    const user = makeUser({ id: 30 });
    User.findByPk.mockResolvedValue(user);
    banIdentifier.mockResolvedValue({
      reason: "ADMIN_BAN",
      until: null,
      permanent: true,
    });

    const res = await request(app)
      .post("/api/admin/users/30/ban")
      .set("x-role", "super_admin")
      .send({ reason: "ADMIN_BAN" });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(banIdentifier).toHaveBeenCalledWith("user:30", {
      reason: "ADMIN_BAN",
      durationSeconds: null,
    });
  });

  it("POST /api/admin/users/:userId/unban unbans user for super admin", async () => {
    const user = makeUser({ id: 31 });
    User.findByPk.mockResolvedValue(user);
    unbanIdentifier.mockResolvedValue(true);

    const res = await request(app)
      .post("/api/admin/users/31/unban")
      .set("x-role", "super_admin")
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(unbanIdentifier).toHaveBeenCalledWith("user:31");
  });

  it("PUT /api/admin/settings persists provided fields", async () => {
    SystemSetting.set.mockResolvedValue(true);

    const res = await request(app)
      .put("/api/admin/settings")
      .set("x-role", "admin")
      .send({
        system_fee: 0.006,
        vip_discount: 0.001,
        tax_percent: 0.09,
        default_daily_limit: 200000000,
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(SystemSetting.set).toHaveBeenCalledWith(
      "system_fee",
      0.006,
      "number",
      "کارمزد سیستم"
    );
    expect(SystemSetting.set).toHaveBeenCalledWith(
      "tax_percent",
      0.09,
      "number",
      "درصد مالیات/کارمزد پایه"
    );
  });

  it("PUT /api/admin/trading/flags/:productType updates product trading flag", async () => {
    tradingAvailabilityService.setFlag.mockResolvedValue({
      toJSON: () => ({ product_type: "buy_full", is_enabled: false }),
    });

    const res = await request(app)
      .put("/api/admin/trading/flags/buy_full")
      .set("x-role", "admin")
      .set("x-user-id", "70")
      .send({ is_enabled: false, reason: "manual disable" });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(tradingAvailabilityService.setFlag).toHaveBeenCalledWith(
      "buy_full",
      false,
      {
        reason: "manual disable",
        updatedBy: 70,
      }
    );
  });

  it("POST /api/admin/trading/status updates global trading status", async () => {
    tradingStatusService.setStatus.mockResolvedValue({
      isOpen: false,
      nextOpenAt: "2026-02-16T09:00:00.000Z",
      reason: null,
    });

    const res = await request(app)
      .post("/api/admin/trading/status")
      .set("x-role", "admin")
      .set("x-user-id", "71")
      .send({ isOpen: false });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(tradingStatusService.setStatus).toHaveBeenCalledWith({
      isOpen: false,
      nextOpenAt: undefined,
    });
  });
});
