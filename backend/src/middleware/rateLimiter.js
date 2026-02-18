const { redisOps, REDIS_KEYS } = require("../config/redis");
const { SECURITY_CONFIG } = require("../config/security");
const { RESPONSE_CODES, ERROR_MESSAGES } = require("../config/constants");
const { errorResponse } = require("../utils/helpers");
const logger = require("../utils/logger");

const isDevEnvironment = () => process.env.NODE_ENV !== "production";

const getDevMultiplier = () => {
  const raw = parseInt(process.env.RATE_LIMIT_DEV_MULTIPLIER, 10);
  return Number.isFinite(raw) && raw > 0 ? raw : 20;
};

const adjustForDev = (value, { min } = {}) => {
  if (!isDevEnvironment()) return value;
  const next = Math.ceil(value * getDevMultiplier());
  if (typeof min === "number") return Math.max(next, min);
  return next;
};

const isBanEnabled = () => SECURITY_CONFIG.USER_BAN.ENABLED;

const getBanKey = (identifier) => REDIS_KEYS.RATE_BAN(identifier);

async function checkBan(identifier) {
  if (!isBanEnabled()) return null;
  try {
    const ban = await redisOps.get(getBanKey(identifier));
    if (!ban) return null;
    // If temporary ban expired but key still exists (unlikely), ignore
    if (!ban.permanent && ban.until && Date.now() > ban.until) {
      await redisOps.del(getBanKey(identifier));
      await redisOps.srem(REDIS_KEYS.RATE_BAN_LIST, identifier);
      return null;
    }
    return ban;
  } catch (error) {
    // اگر Redis در دسترس نباشد، نگذاریم اتصال/درخواست قطع شود
    logger.warn("checkBan failed, skipping ban enforcement", {
      identifier,
      error: error.message,
    });
    return null;
  }
}

async function banIdentifier(identifier, { reason = "ADMIN_BAN", durationSeconds = null } = {}) {
  if (!isBanEnabled()) return null;
  const permanent = !durationSeconds;
  const payload = {
    identifier,
    offenseCount: null,
    permanent,
    createdAt: Date.now(),
    reason,
    until: permanent ? null : Date.now() + durationSeconds * 1000,
  };

  if (permanent) {
    await redisOps.set(getBanKey(identifier), payload);
  } else {
    await redisOps.setex(getBanKey(identifier), durationSeconds, payload);
  }

  await redisOps.sadd(REDIS_KEYS.RATE_BAN_LIST, identifier);
  return payload;
}

async function unbanIdentifier(identifier) {
  if (!isBanEnabled()) return;
  await redisOps.del(getBanKey(identifier));
  await redisOps.srem(REDIS_KEYS.RATE_BAN_LIST, identifier);
}

/**
 * Rate limiter middleware using Redis
 */
const rateLimiter = (options = {}) => {
  const {
    windowMs = SECURITY_CONFIG.RATE_LIMIT.WINDOW_MS,
    maxRequests = SECURITY_CONFIG.RATE_LIMIT.MAX_REQUESTS,
    keyGenerator = (req) => req.ip,
    skipSuccessfulRequests = false,
    skipFailedRequests = false,
  } = options;

  const effectiveMaxRequests = adjustForDev(maxRequests, { min: maxRequests });

  return async (req, res, next) => {
    try {
      const identifier = keyGenerator(req);
      const key = REDIS_KEYS.RATE_LIMIT(identifier);
      const windowInSeconds = Math.ceil(windowMs / 1000);

      // Increment request count
      const currentCount = await redisOps.incrWithExpiry(key, windowInSeconds);

      if (currentCount === null) {
        // Redis error, allow request but log
        logger.warn("Rate limiter Redis error, allowing request");
        return next();
      }

      // Set rate limit headers
      res.setHeader("X-RateLimit-Limit", effectiveMaxRequests);
      res.setHeader(
        "X-RateLimit-Remaining",
        Math.max(0, effectiveMaxRequests - currentCount)
      );
      res.setHeader("X-RateLimit-Reset", Date.now() + windowMs);

      // Check if limit exceeded
      if (currentCount > effectiveMaxRequests) {
        logger.logSecurity("Rate limit exceeded", {
          key: identifier,
          count: currentCount,
          limit: effectiveMaxRequests,
        });

        return res
          .status(RESPONSE_CODES.RATE_LIMIT)
          .json(errorResponse(ERROR_MESSAGES.RATE_LIMIT_EXCEEDED));
      }

      // Handle skip options
      const originalEnd = res.end;
      res.end = function (...args) {
        const shouldSkip =
          (skipSuccessfulRequests && res.statusCode < 400) ||
          (skipFailedRequests && res.statusCode >= 400);

        if (shouldSkip) {
          // Decrement counter if we're skipping this request
          redisOps.get(key).then((count) => {
            if (count && count > 0) {
              redisOps.setex(key, windowInSeconds, count - 1);
            }
          });
        }

        originalEnd.apply(res, args);
      };

      next();
    } catch (error) {
      logger.logError(error, req, { middleware: "rateLimiter" });
      // On error, allow the request
      next();
    }
  };
};

/**
 * Login rate limiter - stricter limits
 */
const loginRateLimiter = rateLimiter({
  windowMs: SECURITY_CONFIG.RATE_LIMIT.WINDOW_MS,
  maxRequests: adjustForDev(SECURITY_CONFIG.RATE_LIMIT.MAX_LOGIN_ATTEMPTS, {
    min: 20,
  }),
  keyGenerator: (req) => `login:${req.body.username || req.ip}`,
  skipSuccessfulRequests: true, // Only count failed login attempts
});

/**
 * OTP request rate limiter
 */
const otpRequestRateLimiter = rateLimiter({
  windowMs: SECURITY_CONFIG.RATE_LIMIT.OTP_REQUEST_WINDOW_MS,
  maxRequests: adjustForDev(SECURITY_CONFIG.RATE_LIMIT.MAX_OTP_REQUESTS, {
    min: 20,
  }),
  keyGenerator: (req) => `otp:${req.body.phone || req.ip}`,
});

/**
 * API rate limiter - general endpoints
 */
const apiRateLimiter = rateLimiter({
  windowMs: SECURITY_CONFIG.RATE_LIMIT.WINDOW_MS,
  maxRequests: adjustForDev(SECURITY_CONFIG.RATE_LIMIT.MAX_REQUESTS, {
    min: 1000,
  }),
  keyGenerator: (req) => (req.user ? `user:${req.user.id}` : `ip:${req.ip}`),
});

/**
 * Order creation rate limiter
 */
const orderRateLimiter = rateLimiter({
  windowMs: SECURITY_CONFIG.RATE_LIMIT.ORDER_WINDOW_MS,
  maxRequests: adjustForDev(SECURITY_CONFIG.RATE_LIMIT.ORDER_MAX_REQUESTS, {
    min: SECURITY_CONFIG.RATE_LIMIT.ORDER_MAX_REQUESTS,
  }),
  keyGenerator: (req) => `order:${req.user.id}`,
});

/**
 * Price update rate limiter (for extension)
 */
const priceUpdateRateLimiter = rateLimiter({
  windowMs: SECURITY_CONFIG.RATE_LIMIT.PRICE_WINDOW_MS,
  maxRequests: adjustForDev(SECURITY_CONFIG.RATE_LIMIT.PRICE_MAX_REQUESTS, {
    min: SECURITY_CONFIG.RATE_LIMIT.PRICE_MAX_REQUESTS,
  }),
  keyGenerator: (req) => `price:${req.extId || req.ip}`,
});

module.exports = {
  rateLimiter,
  loginRateLimiter,
  apiRateLimiter,
  orderRateLimiter,
  priceUpdateRateLimiter,
  otpRequestRateLimiter,
  checkBan,
  banIdentifier,
  unbanIdentifier,
};
