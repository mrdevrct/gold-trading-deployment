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
    set: jest.fn(),
    del: jest.fn(),
    sadd: jest.fn(),
    srem: jest.fn(),
  },
  REDIS_KEYS: {
    RATE_LIMIT: (identifier) => `rate:${identifier}`,
    RATE_BAN: (identifier) => `rate:ban:${identifier}`,
    RATE_BAN_LIST: "rate:ban:list",
  },
}));

const { redisOps } = require("../../src/config/redis");
const {
  rateLimiter,
  loginRateLimiter,
  otpRequestRateLimiter,
  apiRateLimiter,
  orderRateLimiter,
  checkBan,
  banIdentifier,
  unbanIdentifier,
} = require("../../src/middleware/rateLimiter");

describe("route-level rate limiter middleware", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.NODE_ENV = "production";
  });

  const makeApp = () => {
    const app = express();
    app.use(express.json());
    return app;
  };

  it("allows request under limit and sets rate headers", async () => {
    redisOps.incrWithExpiry.mockResolvedValue(1);

    const app = makeApp();
    app.get(
      "/limited",
      rateLimiter({
        windowMs: 60_000,
        maxRequests: 2,
        keyGenerator: () => "ip:1.1.1.1",
      }),
      (_req, res) => res.status(200).json({ ok: true })
    );

    const res = await request(app).get("/limited");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(res.headers["x-ratelimit-limit"]).toBe("2");
    expect(res.headers["x-ratelimit-remaining"]).toBe("1");
    expect(redisOps.incrWithExpiry).toHaveBeenCalledWith("rate:ip:1.1.1.1", 60);
  });

  it("blocks request when limit is exceeded", async () => {
    redisOps.incrWithExpiry.mockResolvedValue(3);

    const app = makeApp();
    app.get(
      "/limited",
      rateLimiter({
        windowMs: 60_000,
        maxRequests: 2,
        keyGenerator: () => "ip:2.2.2.2",
      }),
      (_req, res) => res.status(200).json({ ok: true })
    );

    const res = await request(app).get("/limited");

    expect(res.status).toBe(429);
    expect(res.body.success).toBe(false);
  });

  it("allows request when redis counter is unavailable", async () => {
    redisOps.incrWithExpiry.mockResolvedValue(null);

    const app = makeApp();
    app.get(
      "/limited",
      rateLimiter({
        windowMs: 60_000,
        maxRequests: 2,
        keyGenerator: () => "ip:3.3.3.3",
      }),
      (_req, res) => res.status(200).json({ ok: true })
    );

    const res = await request(app).get("/limited");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it("loginRateLimiter decrements counter for successful requests (skipSuccessfulRequests)", async () => {
    redisOps.incrWithExpiry.mockResolvedValue(1);
    redisOps.get.mockResolvedValue(1);
    redisOps.setex.mockResolvedValue(true);

    const app = makeApp();
    app.post("/login", loginRateLimiter, (_req, res) => {
      res.status(200).json({ ok: true });
    });

    const res = await request(app).post("/login").send({ username: "alice" });
    expect(res.status).toBe(200);

    await new Promise((resolve) => setImmediate(resolve));
    expect(redisOps.setex).toHaveBeenCalledWith("rate:login:alice", 60, 0);
  });

  it("checkBan clears expired temporary ban", async () => {
    redisOps.get.mockResolvedValue({
      permanent: false,
      until: Date.now() - 5_000,
    });
    redisOps.del.mockResolvedValue(true);
    redisOps.srem.mockResolvedValue(true);

    const result = await checkBan("user:10");

    expect(result).toBeNull();
    expect(redisOps.del).toHaveBeenCalledWith("rate:ban:user:10");
    expect(redisOps.srem).toHaveBeenCalledWith("rate:ban:list", "user:10");
  });

  it("banIdentifier stores permanent and temporary bans correctly", async () => {
    redisOps.set.mockResolvedValue(true);
    redisOps.setex.mockResolvedValue(true);
    redisOps.sadd.mockResolvedValue(true);

    const permanent = await banIdentifier("user:11", { reason: "ADMIN_BAN" });
    const temporary = await banIdentifier("user:12", {
      reason: "RATE_LIMIT",
      durationSeconds: 120,
    });

    expect(permanent).toEqual(expect.objectContaining({ permanent: true }));
    expect(temporary).toEqual(expect.objectContaining({ permanent: false }));
    expect(redisOps.set).toHaveBeenCalledWith(
      "rate:ban:user:11",
      expect.any(Object)
    );
    expect(redisOps.setex).toHaveBeenCalledWith(
      "rate:ban:user:12",
      120,
      expect.any(Object)
    );
  });

  it("unbanIdentifier removes ban keys", async () => {
    redisOps.del.mockResolvedValue(true);
    redisOps.srem.mockResolvedValue(true);

    await unbanIdentifier("user:13");

    expect(redisOps.del).toHaveBeenCalledWith("rate:ban:user:13");
    expect(redisOps.srem).toHaveBeenCalledWith("rate:ban:list", "user:13");
  });

  it("isolates login rate-limit by username for users behind same IP", async () => {
    const counters = new Map();
    redisOps.incrWithExpiry.mockImplementation(async (key) => {
      const next = (counters.get(key) || 0) + 1;
      counters.set(key, next);
      return next;
    });
    redisOps.get.mockImplementation(async (key) => counters.get(key) || 0);
    redisOps.setex.mockImplementation(async (key, _ttl, value) => {
      counters.set(key, value);
      return true;
    });

    const app = makeApp();
    app.post("/login", loginRateLimiter, (_req, res) =>
      res.status(401).json({ ok: false })
    );

    const first = await request(app)
      .post("/login")
      .set("x-forwarded-for", "10.0.0.10")
      .send({ username: "alice" });
    expect(first.status).toBe(401);

    const otherUser = await request(app)
      .post("/login")
      .set("x-forwarded-for", "10.0.0.10")
      .send({ username: "bob" });
    expect(otherUser.status).toBe(401);
    expect(redisOps.incrWithExpiry).toHaveBeenCalledWith("rate:login:alice", 60);
    expect(redisOps.incrWithExpiry).toHaveBeenCalledWith("rate:login:bob", 60);
  });

  it("isolates OTP rate-limit by phone for users behind same IP", async () => {
    const counters = new Map();
    redisOps.incrWithExpiry.mockImplementation(async (key) => {
      const next = (counters.get(key) || 0) + 1;
      counters.set(key, next);
      return next;
    });

    const app = makeApp();
    app.post("/otp", otpRequestRateLimiter, (_req, res) =>
      res.status(200).json({ ok: true })
    );

    const first = await request(app)
      .post("/otp")
      .set("x-forwarded-for", "10.0.0.20")
      .send({ phone: "09120000001" });
    expect(first.status).toBe(200);

    const otherPhone = await request(app)
      .post("/otp")
      .set("x-forwarded-for", "10.0.0.20")
      .send({ phone: "09120000002" });
    expect(otherPhone.status).toBe(200);
    expect(redisOps.incrWithExpiry).toHaveBeenCalledWith("rate:otp:09120000001", 60);
    expect(redisOps.incrWithExpiry).toHaveBeenCalledWith("rate:otp:09120000002", 60);
  });

  it("isolates API limiter by authenticated user id, not shared IP", async () => {
    const counters = new Map();
    redisOps.incrWithExpiry.mockImplementation(async (key) => {
      const next = (counters.get(key) || 0) + 1;
      counters.set(key, next);
      return next;
    });

    const app = makeApp();
    app.get(
      "/orders",
      (req, _res, next) => {
        req.user = { id: Number(req.headers["x-user-id"]) || 1 };
        next();
      },
      apiRateLimiter,
      (_req, res) => res.status(200).json({ ok: true })
    );

    const first = await request(app)
      .get("/orders")
      .set("x-forwarded-for", "10.0.0.30")
      .set("x-user-id", "101");
    expect(first.status).toBe(200);

    const otherUser = await request(app)
      .get("/orders")
      .set("x-forwarded-for", "10.0.0.30")
      .set("x-user-id", "102");
    expect(otherUser.status).toBe(200);
    expect(redisOps.incrWithExpiry).toHaveBeenCalledWith("rate:user:101", 60);
    expect(redisOps.incrWithExpiry).toHaveBeenCalledWith("rate:user:102", 60);
  });

  it("isolates order creation limiter by user id, not shared IP", async () => {
    const counters = new Map();
    redisOps.incrWithExpiry.mockImplementation(async (key) => {
      const next = (counters.get(key) || 0) + 1;
      counters.set(key, next);
      return next;
    });

    const app = makeApp();
    app.post(
      "/orders",
      (req, _res, next) => {
        req.user = { id: Number(req.headers["x-user-id"]) || 1 };
        next();
      },
      orderRateLimiter,
      (_req, res) => res.status(201).json({ ok: true })
    );

    const first = await request(app)
      .post("/orders")
      .set("x-forwarded-for", "10.0.0.40")
      .set("x-user-id", "201")
      .send({ amount: 1 });
    expect(first.status).toBe(201);

    const otherUser = await request(app)
      .post("/orders")
      .set("x-forwarded-for", "10.0.0.40")
      .set("x-user-id", "202")
      .send({ amount: 1 });
    expect(otherUser.status).toBe(201);
    expect(redisOps.incrWithExpiry).toHaveBeenCalledWith("rate:order:201", 60);
    expect(redisOps.incrWithExpiry).toHaveBeenCalledWith("rate:order:202", 60);
  });
});
