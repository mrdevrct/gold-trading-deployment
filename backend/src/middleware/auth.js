const jwt = require("jsonwebtoken");
const { SECURITY_CONFIG } = require("../config/security");
const {
  ERROR_MESSAGES,
  RESPONSE_CODES,
  USER_ROLES,
} = require("../config/constants");
const { errorResponse } = require("../utils/helpers");
const logger = require("../utils/logger");
const ACCESS_TOKEN_COOKIE = "access_token";
const SUPER_ADMIN_ROLE = "super_admin";

/**
 * Verify JWT Token Middleware
 */
const authenticateToken = async (req, res, next) => {
  try {
    const authHeader = req.headers["authorization"];
    const bearerToken = authHeader && authHeader.split(" ")[1]; // Bearer TOKEN
    const cookieToken = req.cookies?.[ACCESS_TOKEN_COOKIE];
    const token = bearerToken || cookieToken;

    if (!token) {
      return res
        .status(RESPONSE_CODES.UNAUTHORIZED)
        .json(errorResponse(ERROR_MESSAGES.UNAUTHORIZED));
    }

    let decoded;
    try {
      decoded = jwt.verify(token, SECURITY_CONFIG.JWT.SECRET);
    } catch (err) {
      logger.logSecurity("JWT verification failed", { error: err.message });

      if (err.name === "TokenExpiredError") {
        return res
          .status(RESPONSE_CODES.UNAUTHORIZED)
          .json(errorResponse(ERROR_MESSAGES.TOKEN_EXPIRED));
      }

      return res
        .status(RESPONSE_CODES.UNAUTHORIZED)
        .json(errorResponse(ERROR_MESSAGES.TOKEN_INVALID));
    }

    req.user = decoded;
    next();
  } catch (error) {
    logger.logError(error, req, { middleware: "authenticateToken" });
    return res
      .status(RESPONSE_CODES.SERVER_ERROR)
      .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
  }
};

/**
 * Check if user has required role
 */
const authorizeRole = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res
        .status(RESPONSE_CODES.UNAUTHORIZED)
        .json(errorResponse(ERROR_MESSAGES.UNAUTHORIZED));
    }

    if (!allowedRoles.includes(req.user.role)) {
      logger.logSecurity("Unauthorized role access attempt", {
        userId: req.user.id,
        userRole: req.user.role,
        requiredRoles: allowedRoles,
        path: req.path,
      });

      return res
        .status(RESPONSE_CODES.FORBIDDEN)
        .json(errorResponse("دسترسی به این منبع برای شما مجاز نیست"));
    }

    next();
  };
};

/**
 * Check if user is admin
 */
const isAdmin = authorizeRole(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN);

/**
 * Check if user is super admin
 */
const isSuperAdmin = authorizeRole(USER_ROLES.SUPER_ADMIN);

/**
 * Check if user is VIP or higher
 */
const isVIP = authorizeRole(
  USER_ROLES.VIP,
  USER_ROLES.ADMIN,
  USER_ROLES.SUPER_ADMIN
);

/**
 * Optional authentication - doesn't fail if no token
 */
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers["authorization"];
    const bearerToken = authHeader && authHeader.split(" ")[1];
    const cookieToken = req.cookies?.[ACCESS_TOKEN_COOKIE];
    const token = bearerToken || cookieToken;

    if (!token) {
      return next();
    }

    try {
      const decoded = jwt.verify(token, SECURITY_CONFIG.JWT.SECRET);
      if (decoded?.id) {
        req.user = decoded;
      }
    } catch {
      // ignore
    }
    next();
  } catch (error) {
    next();
  }
};

/**
 * Generate JWT Token
 */
const generateToken = (
  user,
  expiresIn = SECURITY_CONFIG.JWT.ACCESS_TOKEN_EXPIRY
) => {
  const payload = {
    id: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
    vip_tier: user.vip_tier,
  };

  return jwt.sign(payload, SECURITY_CONFIG.JWT.SECRET, {
    expiresIn,
    algorithm: SECURITY_CONFIG.JWT.ALGORITHM,
  });
};

/**
 * Generate Refresh Token
 */
const generateRefreshToken = (user) => {
  return generateToken(user, SECURITY_CONFIG.JWT.REFRESH_TOKEN_EXPIRY);
};

/**
 * Verify Refresh Token
 */
const verifyRefreshToken = (token) => {
  try {
    return jwt.verify(token, SECURITY_CONFIG.JWT.SECRET);
  } catch (error) {
    return null;
  }
};

module.exports = {
  authenticateToken,
  authorizeRole,
  isAdmin,
  isSuperAdmin,
  isVIP,
  optionalAuth,
  generateToken,
  generateRefreshToken,
  verifyRefreshToken,
};
