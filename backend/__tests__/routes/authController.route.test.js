process.env.ALLOW_ACCESS_TOKEN_REFRESH = "false";
process.env.ACCOUNT_BAN_ENABLED = "true";
process.env.NODE_ENV = "development";

const express = require("express");
const request = require("supertest");
const cookieParser = require("cookie-parser");

jest.mock("../../src/utils/logger", () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  logError: jest.fn(),
  logSecurity: jest.fn(),
}));

jest.mock("../../src/middleware/rateLimiter", () => ({
  checkBan: jest.fn(),
  loginRateLimiter: (_req, _res, next) => next(),
  otpRequestRateLimiter: (_req, _res, next) => next(),
}));

jest.mock("../../src/middleware/auth", () => ({
  authenticateToken: (req, _res, next) => {
    req.user = { id: 999, role: "user" };
    next();
  },
  optionalAuth: (_req, _res, next) => next(),
}));

jest.mock("../../src/config/security", () => ({
  SECURITY_CONFIG: {
    USER_BAN: { ENABLED: true },
    JWT: {
      SECRET: "test-jwt-secret",
      ACCESS_TOKEN_EXPIRY: "12h",
    },
    PASSWORD: {
      MIN_LENGTH: 8,
      MAX_LENGTH: 128,
    },
    CSRF: {
      HEADER_NAME: "x-csrf-token",
      COOKIE_NAME: "csrf_token",
    },
  },
  csrfService: {
    generateToken: jest.fn(() => "csrf-test-token"),
  },
}));

jest.mock("../../src/config/redis", () => ({
  redisOps: {
    setex: jest.fn(),
    get: jest.fn(),
    del: jest.fn(),
  },
  REDIS_KEYS: {
    CSRF_TOKEN: (userId) => `csrf:${userId}`,
    PASSWORD_RESET: (jti) => `pwdreset:${jti}`,
  },
}));

jest.mock("../../src/config/sms", () => ({
  SMS_CONFIG: {},
}));

jest.mock("../../src/services/notifications/smsService", () => ({
  sendLoginNotification: jest.fn(() => Promise.resolve({ success: true })),
  sendPatternMessage: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock("../../src/services/websocket/notificationSocket", () => ({
  broadcast: jest.fn(),
}));

jest.mock("../../src/services/auth/jwtService", () => ({
  generateTokenPair: jest.fn(),
  refreshAccessToken: jest.fn(),
  verifyToken: jest.fn(),
  revokeRefreshToken: jest.fn(),
  generateAccessToken: jest.fn(),
  generatePasswordResetToken: jest.fn(),
  verifyPasswordResetToken: jest.fn(),
}));

jest.mock("../../src/services/auth/otpService", () => {
  class OTPError extends Error {
    constructor(code) {
      super(code);
      this.code = code;
      this.name = "OTPError";
    }
  }

  return {
    OTPError,
    sendOTP: jest.fn(),
    verifyOTP: jest.fn(),
  };
});

jest.mock("../../src/models", () => ({
  User: {
    findOne: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    findByPk: jest.fn(),
  },
}));

jest.mock("../../src/models/SystemSetting", () => ({
  get: jest.fn(),
}));

const authRoutes = require("../../src/routes/auth");
const { User } = require("../../src/models");
const SystemSetting = require("../../src/models/SystemSetting");
const jwtService = require("../../src/services/auth/jwtService");
const otpService = require("../../src/services/auth/otpService");
const { checkBan } = require("../../src/middleware/rateLimiter");
const { redisOps } = require("../../src/config/redis");
const { csrfService } = require("../../src/config/security");

const makeUser = (overrides = {}) => ({
  id: 10,
  username: "ali",
  full_name: "Ali Test",
  phone: "09123456789",
  role: "user",
  is_verified: true,
  is_active: true,
  daily_limit: 1000000,
  transaction_limit: 500000,
  user_fee: 0.005,
  comparePassword: jest.fn().mockResolvedValue(true),
  save: jest.fn().mockResolvedValue(true),
  toJSON: jest.fn(function toJSON() {
    return {
      id: this.id,
      username: this.username,
      full_name: this.full_name,
      phone: this.phone,
      role: this.role,
      is_verified: this.is_verified,
      is_active: this.is_active,
      daily_limit: this.daily_limit,
      transaction_limit: this.transaction_limit,
      user_fee: this.user_fee,
    };
  }),
  ...overrides,
});

describe("route-level auth controller", () => {
  let app;

  beforeEach(() => {
    jest.clearAllMocks();
    app = express();
    app.use(express.json());
    app.use(cookieParser());
    app.use("/api/auth", authRoutes);

    checkBan.mockResolvedValue(null);
    redisOps.setex.mockResolvedValue(true);
    redisOps.del.mockResolvedValue(true);
  });

  it("POST /api/auth/register creates user and sends OTP", async () => {
    User.findOne.mockResolvedValue(null);
    User.count.mockResolvedValue(1);
    SystemSetting.get.mockResolvedValue(0.006);

    const createdUser = makeUser({
      id: 101,
      username: "new_user",
      full_name: "New User",
      phone: "09120000000",
      is_verified: false,
    });
    User.create.mockResolvedValue(createdUser);
    otpService.sendOTP.mockResolvedValue({ success: true });

    const res = await request(app).post("/api/auth/register").send({
      username: "new_user",
      password: "Password123",
      full_name: "New User",
      phone: "09120000000",
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.requires_verification).toBe(true);
    expect(otpService.sendOTP).toHaveBeenCalledWith("09120000000", "register", {
      userId: 101,
    });
    expect(User.create).toHaveBeenCalledWith(
      expect.objectContaining({
        username: "new_user",
        role: "user",
        user_fee: 0.006,
      })
    );
  });

  it("POST /api/auth/register returns conflict for verified existing user", async () => {
    User.findOne.mockResolvedValue(makeUser({ is_verified: true }));

    const res = await request(app).post("/api/auth/register").send({
      username: "ali",
      password: "Password123",
      full_name: "Ali Test",
      phone: "09123456789",
    });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
  });

  it("POST /api/auth/login returns 401 for unknown user", async () => {
    User.findOne.mockResolvedValue(null);

    const res = await request(app).post("/api/auth/login").send({
      username: "nouser",
      password: "Password123",
    });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it("POST /api/auth/login returns 403 for banned user", async () => {
    User.findOne.mockResolvedValue(makeUser({ id: 55 }));
    checkBan.mockResolvedValue({ reason: "ADMIN_BAN", permanent: true });

    const res = await request(app).post("/api/auth/login").send({
      username: "ali",
      password: "Password123",
    });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it("POST /api/auth/login sends OTP on valid credentials", async () => {
    const user = makeUser({ id: 77 });
    User.findOne.mockResolvedValue(user);
    otpService.sendOTP.mockResolvedValue({ success: true });

    const res = await request(app).post("/api/auth/login").send({
      username: "ali",
      password: "Password123",
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.requires_verification).toBe(true);
    expect(otpService.sendOTP).toHaveBeenCalledWith("09123456789", "login", {
      userId: 77,
    });
  });

  it("POST /api/auth/verify-otp returns 429 for too many attempts", async () => {
    User.findOne.mockResolvedValue(makeUser({ id: 88 }));
    otpService.verifyOTP.mockResolvedValue({
      valid: false,
      reason: "TOO_MANY_ATTEMPTS",
    });

    const res = await request(app).post("/api/auth/verify-otp").send({
      phone: "09123456789",
      code: "123456",
      purpose: "login",
    });

    expect(res.status).toBe(429);
    expect(res.body.success).toBe(false);
  });

  it("POST /api/auth/verify-otp issues tokens, csrf, and cookies on success", async () => {
    const user = makeUser({ id: 89, is_verified: false });
    User.findOne.mockResolvedValue(user);
    otpService.verifyOTP.mockResolvedValue({
      valid: true,
      purpose: "login",
    });
    jwtService.generateTokenPair.mockReturnValue({
      accessToken: "access-token",
      refreshToken: "refresh-token",
      refreshTokenJti: "jti-1",
      expiresIn: "12h",
    });
    csrfService.generateToken.mockReturnValue("csrf-test-token");

    const res = await request(app).post("/api/auth/verify-otp").send({
      phone: "09123456789",
      code: "123456",
      purpose: "login",
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBe("access-token");
    expect(res.body.data.refreshToken).toBe("refresh-token");
    expect(res.body.data.csrfToken).toBe("csrf-test-token");
    expect(redisOps.setex).toHaveBeenCalledWith(
      "csrf:89",
      expect.any(Number),
      "csrf-test-token"
    );
    expect(res.headers["x-csrf-token"]).toBe("csrf-test-token");
    expect(res.headers["set-cookie"]).toEqual(
      expect.arrayContaining([
        expect.stringContaining("access_token=access-token"),
        expect.stringContaining("refresh_token=refresh-token"),
        expect.stringContaining("csrf_token=csrf-test-token"),
      ])
    );
  });

  it("POST /api/auth/refresh returns 400 when refresh token is missing", async () => {
    const res = await request(app).post("/api/auth/refresh").send({});

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it("POST /api/auth/refresh returns new access token for valid refresh token", async () => {
    jwtService.refreshAccessToken.mockResolvedValue({
      accessToken: "new-access",
      expiresIn: "12h",
    });

    const res = await request(app).post("/api/auth/refresh").send({
      refreshToken: "valid-refresh-token",
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBe("new-access");
    expect(jwtService.refreshAccessToken).toHaveBeenCalledWith(
      "valid-refresh-token"
    );
  });

  it("POST /api/auth/logout returns 400 when refresh token is missing", async () => {
    const res = await request(app).post("/api/auth/logout").send({});
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it("POST /api/auth/logout revokes token and clears cookies", async () => {
    jwtService.verifyToken.mockReturnValue({
      valid: true,
      decoded: { id: 65 },
    });
    jwtService.revokeRefreshToken.mockResolvedValue(true);

    const res = await request(app).post("/api/auth/logout").send({
      refreshToken: "refresh-token",
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(redisOps.del).toHaveBeenCalledWith("csrf:65");
    expect(res.headers["set-cookie"]).toEqual(
      expect.arrayContaining([
        expect.stringContaining("access_token="),
        expect.stringContaining("refresh_token="),
        expect.stringContaining("csrf_token="),
      ])
    );
  });
});
