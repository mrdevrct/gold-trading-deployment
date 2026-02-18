const { csrfService, SECURITY_CONFIG } = require("../config/security");
const { redisOps, REDIS_KEYS } = require("../config/redis");
const {
  ERROR_MESSAGES,
  RESPONSE_CODES,
  TIMEOUTS,
} = require("../config/constants");
const { errorResponse } = require("../utils/helpers");
const logger = require("../utils/logger");

/**
 * Generate and set CSRF token
 */
const generateCSRFToken = async (req, res, next) => {
  try {
    if (!req.user) {
      return next();
    }

    // Generate new CSRF token
    const csrfToken = csrfService.generateToken();

    // Store in Redis with expiry
    const key = REDIS_KEYS.CSRF_TOKEN(req.user.id);
    await redisOps.setex(key, TIMEOUTS.CSRF_TOKEN_TTL, csrfToken);

    // Set cookie
    res.cookie(SECURITY_CONFIG.CSRF.COOKIE_NAME, csrfToken, {
      httpOnly: false, // Frontend needs to read this
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      maxAge: TIMEOUTS.CSRF_TOKEN_TTL * 1000,
    });

    // Also send in header for immediate use
    res.setHeader(SECURITY_CONFIG.CSRF.HEADER_NAME, csrfToken);

    next();
  } catch (error) {
    logger.logError(error, req, { middleware: "generateCSRFToken" });
    next();
  }
};

/**
 * Verify CSRF token for state-changing operations
 */
const verifyCSRFToken = async (req, res, next) => {
  try {
    // Skip CSRF check for GET, HEAD, OPTIONS
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      return next();
    }

    if (!req.user) {
      return res
        .status(RESPONSE_CODES.UNAUTHORIZED)
        .json(errorResponse(ERROR_MESSAGES.UNAUTHORIZED));
    }

    // Get CSRF token from header
    const csrfToken =
      req.headers[SECURITY_CONFIG.CSRF.HEADER_NAME.toLowerCase()];

    if (!csrfToken) {
      logger.logSecurity("CSRF token missing", {
        userId: req.user.id,
        method: req.method,
        path: req.path,
      });

      return res
        .status(RESPONSE_CODES.FORBIDDEN)
        .json(errorResponse(ERROR_MESSAGES.CSRF_MISSING));
    }

    // Validate token format
    if (!csrfService.validateToken(csrfToken)) {
      logger.logSecurity("Invalid CSRF token format", {
        userId: req.user.id,
        token: csrfToken.substring(0, 10) + "...",
      });

      return res
        .status(RESPONSE_CODES.FORBIDDEN)
        .json(errorResponse(ERROR_MESSAGES.CSRF_INVALID));
    }

    // Get stored token from Redis
    const key = REDIS_KEYS.CSRF_TOKEN(req.user.id);
    const storedToken = await redisOps.get(key);

    if (!storedToken) {
      // Fallback for local/dev when Redis is not required/available:
      // accept if header token matches CSRF cookie (double-submit pattern).
      const redisRequired = String(process.env.REQUIRE_REDIS || "false").toLowerCase() === "true";
      const allowFallback = !redisRequired && process.env.NODE_ENV !== "production";
      const cookieToken = req.cookies?.[SECURITY_CONFIG.CSRF.COOKIE_NAME];

      if (allowFallback && cookieToken && cookieToken === csrfToken) {
        return next();
      }

      logger.logSecurity("CSRF token expired or not found", {
        userId: req.user.id,
        allowFallback,
      });

      return res
        .status(RESPONSE_CODES.FORBIDDEN)
        .json(errorResponse(ERROR_MESSAGES.CSRF_EXPIRED));
    }

    // Compare tokens
    if (csrfToken !== storedToken) {
      logger.logSecurity("CSRF token mismatch", {
        userId: req.user.id,
        method: req.method,
        path: req.path,
      });

      return res
        .status(RESPONSE_CODES.FORBIDDEN)
        .json(errorResponse(ERROR_MESSAGES.CSRF_INVALID));
    }

    // CSRF token is valid
    next();
  } catch (error) {
    logger.logError(error, req, { middleware: "verifyCSRFToken" });
    return res
      .status(RESPONSE_CODES.SERVER_ERROR)
      .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
  }
};

/**
 * Get CSRF token endpoint
 */
const getCSRFToken = async (req, res) => {
  try {
    if (!req.user) {
      return res
        .status(RESPONSE_CODES.UNAUTHORIZED)
        .json(errorResponse(ERROR_MESSAGES.UNAUTHORIZED));
    }

    // Generate new CSRF token
    const csrfToken = csrfService.generateToken();

    // Store in Redis
    const key = REDIS_KEYS.CSRF_TOKEN(req.user.id);
    await redisOps.setex(key, TIMEOUTS.CSRF_TOKEN_TTL, csrfToken);

    // Set cookie
    res.cookie(SECURITY_CONFIG.CSRF.COOKIE_NAME, csrfToken, {
      httpOnly: false,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      maxAge: TIMEOUTS.CSRF_TOKEN_TTL * 1000,
    });

    return res.json({
      success: true,
      data: {
        csrfToken,
        expiresIn: TIMEOUTS.CSRF_TOKEN_TTL,
      },
    });
  } catch (error) {
    logger.logError(error, req, { endpoint: "getCSRFToken" });
    return res
      .status(RESPONSE_CODES.SERVER_ERROR)
      .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
  }
};

/**
 * Refresh CSRF token
 */
const refreshCSRFToken = async (userId) => {
  try {
    const csrfToken = csrfService.generateToken();
    const key = REDIS_KEYS.CSRF_TOKEN(userId);
    await redisOps.setex(key, TIMEOUTS.CSRF_TOKEN_TTL, csrfToken);
    return csrfToken;
  } catch (error) {
    logger.error("Failed to refresh CSRF token", {
      userId,
      error: error.message,
    });
    return null;
  }
};

module.exports = {
  generateCSRFToken,
  verifyCSRFToken,
  getCSRFToken,
  refreshCSRFToken,
};
