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

jest.mock("jsonwebtoken", () => ({
  verify: jest.fn(),
}));

jest.mock("../../src/config/security", () => ({
  SECURITY_CONFIG: {
    JWT: {
      SECRET: "test-jwt-secret",
    },
    CSRF: {
      HEADER_NAME: "x-csrf-token",
      COOKIE_NAME: "csrf_token",
    },
  },
  csrfService: {
    generateToken: jest.fn(() => "valid-csrf-token"),
    validateToken: jest.fn((token) => token === "valid-csrf-token"),
  },
}));

jest.mock("../../src/config/redis", () => ({
  redisOps: {
    get: jest.fn(),
    setex: jest.fn(),
  },
  REDIS_KEYS: {
    CSRF_TOKEN: (userId) => `csrf:${userId}`,
  },
}));

const jwt = require("jsonwebtoken");
const { redisOps } = require("../../src/config/redis");
const { csrfService } = require("../../src/config/security");
const {
  authenticateToken,
} = require("../../src/middleware/auth");
const {
  verifyCSRFToken,
  generateCSRFToken,
} = require("../../src/middleware/csrf");

describe("route-level auth + csrf middleware", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.NODE_ENV = "development";
    process.env.REQUIRE_REDIS = "false";
  });

  const makeApp = () => {
    const app = express();
    app.use(express.json());
    app.use(cookieParser());
    return app;
  };

  describe("authenticateToken", () => {
    it("returns 401 when no token is provided", async () => {
      const app = makeApp();
      app.get("/protected", authenticateToken, (req, res) => {
        res.json({ success: true });
      });

      const res = await request(app).get("/protected");
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("returns 401 when token is invalid", async () => {
      jwt.verify.mockImplementation(() => {
        const err = new Error("invalid");
        err.name = "JsonWebTokenError";
        throw err;
      });

      const app = makeApp();
      app.get("/protected", authenticateToken, (req, res) => {
        res.json({ success: true });
      });

      const res = await request(app)
        .get("/protected")
        .set("Authorization", "Bearer bad-token");

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("returns 401 when token is expired", async () => {
      jwt.verify.mockImplementation(() => {
        const err = new Error("expired");
        err.name = "TokenExpiredError";
        throw err;
      });

      const app = makeApp();
      app.get("/protected", authenticateToken, (req, res) => {
        res.json({ success: true });
      });

      const res = await request(app)
        .get("/protected")
        .set("Authorization", "Bearer expired-token");

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("accepts a valid bearer token and attaches req.user", async () => {
      jwt.verify.mockReturnValue({ id: 15, role: "user", username: "ali" });

      const app = makeApp();
      app.get("/protected", authenticateToken, (req, res) => {
        res.json({ success: true, userId: req.user.id, role: req.user.role });
      });

      const res = await request(app)
        .get("/protected")
        .set("Authorization", "Bearer good-token");

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true, userId: 15, role: "user" });
    });

    it("accepts access token from cookie when authorization header is missing", async () => {
      jwt.verify.mockReturnValue({ id: 91, role: "admin" });

      const app = makeApp();
      app.get("/protected", authenticateToken, (req, res) => {
        res.json({ success: true, userId: req.user.id });
      });

      const res = await request(app)
        .get("/protected")
        .set("Cookie", ["access_token=cookie-token"]);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true, userId: 91 });
    });
  });

  describe("verifyCSRFToken + generateCSRFToken", () => {
    it("skips CSRF verification for GET requests", async () => {
      const app = makeApp();
      app.get("/state", verifyCSRFToken, (req, res) => {
        res.json({ success: true });
      });

      const res = await request(app).get("/state");
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it("returns 401 for state-changing requests when req.user is missing", async () => {
      const app = makeApp();
      app.post("/state", verifyCSRFToken, (req, res) => {
        res.json({ success: true });
      });

      const res = await request(app).post("/state");
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("returns 403 when csrf header is missing", async () => {
      const app = makeApp();
      app.post(
        "/state",
        (req, _res, next) => {
          req.user = { id: 2 };
          next();
        },
        verifyCSRFToken,
        (req, res) => res.json({ success: true })
      );

      const res = await request(app).post("/state");
      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("returns 403 for invalid csrf token format", async () => {
      const app = makeApp();
      app.post(
        "/state",
        (req, _res, next) => {
          req.user = { id: 2 };
          next();
        },
        verifyCSRFToken,
        (req, res) => res.json({ success: true })
      );

      const res = await request(app)
        .post("/state")
        .set("x-csrf-token", "invalid-token");

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("allows request when csrf token matches value stored in redis", async () => {
      redisOps.get.mockResolvedValue("valid-csrf-token");

      const app = makeApp();
      app.post(
        "/state",
        (req, _res, next) => {
          req.user = { id: 10 };
          next();
        },
        verifyCSRFToken,
        (req, res) => res.json({ success: true })
      );

      const res = await request(app)
        .post("/state")
        .set("x-csrf-token", "valid-csrf-token");

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(redisOps.get).toHaveBeenCalledWith("csrf:10");
    });

    it("returns 403 when csrf token does not match redis value", async () => {
      redisOps.get.mockResolvedValue("different-token");

      const app = makeApp();
      app.post(
        "/state",
        (req, _res, next) => {
          req.user = { id: 10 };
          next();
        },
        verifyCSRFToken,
        (req, res) => res.json({ success: true })
      );

      const res = await request(app)
        .post("/state")
        .set("x-csrf-token", "valid-csrf-token");

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("uses cookie fallback in dev when redis token is missing", async () => {
      redisOps.get.mockResolvedValue(null);

      const app = makeApp();
      app.post(
        "/state",
        (req, _res, next) => {
          req.user = { id: 77 };
          next();
        },
        verifyCSRFToken,
        (req, res) => res.json({ success: true })
      );

      const res = await request(app)
        .post("/state")
        .set("x-csrf-token", "valid-csrf-token")
        .set("Cookie", ["csrf_token=valid-csrf-token"]);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it("does not use cookie fallback in production", async () => {
      process.env.NODE_ENV = "production";
      redisOps.get.mockResolvedValue(null);

      const app = makeApp();
      app.post(
        "/state",
        (req, _res, next) => {
          req.user = { id: 77 };
          next();
        },
        verifyCSRFToken,
        (req, res) => res.json({ success: true })
      );

      const res = await request(app)
        .post("/state")
        .set("x-csrf-token", "valid-csrf-token")
        .set("Cookie", ["csrf_token=valid-csrf-token"]);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("generateCSRFToken stores token and sets cookie/header", async () => {
      redisOps.setex.mockResolvedValue(true);

      const app = makeApp();
      app.get(
        "/csrf",
        (req, _res, next) => {
          req.user = { id: 33 };
          next();
        },
        generateCSRFToken,
        (req, res) => res.status(204).send()
      );

      const res = await request(app).get("/csrf");

      expect(res.status).toBe(204);
      expect(csrfService.generateToken).toHaveBeenCalled();
      expect(redisOps.setex).toHaveBeenCalledWith(
        "csrf:33",
        expect.any(Number),
        "valid-csrf-token"
      );
      expect(res.headers["x-csrf-token"]).toBe("valid-csrf-token");
      expect(res.headers["set-cookie"]).toEqual(
        expect.arrayContaining([expect.stringContaining("csrf_token=valid-csrf-token")])
      );
    });
  });
});
