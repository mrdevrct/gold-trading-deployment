const express = require("express");
const request = require("supertest");

jest.mock("../../src/utils/logger", () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  logError: jest.fn(),
  logSecurity: jest.fn(),
}));

jest.mock("../../src/config/security", () => ({
  SECURITY_CONFIG: {
    USER_BAN: {
      ENABLED: true,
    },
    RATE_LIMIT: {
      WINDOW_MS: 60_000,
      MAX_REQUESTS: 100,
      MAX_LOGIN_ATTEMPTS: 5,
      OTP_REQUEST_WINDOW_MS: 60_000,
      MAX_OTP_REQUESTS: 5,
      ORDER_WINDOW_MS: 60_000,
      ORDER_MAX_REQUESTS: 5,
      PRICE_WINDOW_MS: 1_000,
      PRICE_MAX_REQUESTS: 2,
    },
  },
}));

jest.mock("../../src/config/redis", () => ({
  redisOps: {
    incrWithExpiry: jest.fn(),
    get: jest.fn(),
    setex: jest.fn(),
    del: jest.fn(),
  },
  REDIS_KEYS: {
    RATE_LIMIT: (identifier) => `rate:${identifier}`,
    RATE_BAN: (identifier) => `rate:ban:${identifier}`,
    RATE_BAN_LIST: "rate:ban:list",
  },
}));

jest.mock("../../src/controllers/authController", () => ({
  register: (_req, res) => res.status(201).json({ ok: true }),
  login: (_req, res) => res.status(200).json({ ok: true }),
  loginWithPhone: (_req, res) => res.status(200).json({ ok: true }),
  verifyOTP: (_req, res) => res.status(200).json({ ok: true }),
  logout: (_req, res) => res.status(200).json({ ok: true }),
  refreshToken: (_req, res) => res.status(200).json({ ok: true }),
  getCurrentUser: (_req, res) => res.status(200).json({ ok: true }),
  getCSRFToken: (_req, res) => res.status(200).json({ ok: true }),
  changePassword: (_req, res) => res.status(200).json({ ok: true }),
  forgotPassword: (_req, res) => res.status(200).json({ ok: true }),
  resetPassword: (_req, res) => res.status(200).json({ ok: true }),
  verifyEmail: (_req, res) => res.status(200).json({ ok: true }),
}));

jest.mock("../../src/middleware/auth", () => ({
  authenticateToken: (_req, _res, next) => next(),
  optionalAuth: (_req, _res, next) => next(),
}));

jest.mock("../../src/middleware/csrf", () => ({
  generateCSRFToken: (_req, _res, next) => next(),
}));

const { redisOps } = require("../../src/config/redis");
const authRoutes = require("../../src/routes/auth");

describe("route-level auth validation before rate-limit", () => {
  let app;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.NODE_ENV = "production";
    redisOps.incrWithExpiry.mockResolvedValue(1);
    redisOps.get.mockResolvedValue(1);
    redisOps.setex.mockResolvedValue(true);
  });

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use("/api/auth", authRoutes);
  });

  it("does not consume login rate-limit counter when payload is invalid", async () => {
    const res = await request(app).post("/api/auth/login").send({
      password: "Password123",
    });

    expect(res.status).toBe(400);
    expect(redisOps.incrWithExpiry).not.toHaveBeenCalled();
  });

  it("does not consume phone-login rate-limit counter when payload is invalid", async () => {
    const res = await request(app).post("/api/auth/login-phone").send({
      phone: "0912",
    });

    expect(res.status).toBe(400);
    expect(redisOps.incrWithExpiry).not.toHaveBeenCalled();
  });

  it("consumes login rate-limit counter for valid payload", async () => {
    const res = await request(app).post("/api/auth/login").send({
      username: "ali",
      password: "Password123",
    });

    expect(res.status).toBe(200);
    expect(redisOps.incrWithExpiry).toHaveBeenCalledWith("rate:login:ali", 60);
  });

  it("consumes phone-login rate-limit counter for valid payload", async () => {
    const res = await request(app).post("/api/auth/login-phone").send({
      phone: "09123456789",
    });

    expect(res.status).toBe(200);
    expect(redisOps.incrWithExpiry).toHaveBeenCalledWith(
      "rate:otp:09123456789",
      60
    );
  });
});
