const jwt = require("jsonwebtoken");
const { randomUUID } = require("crypto");
const { SECURITY_CONFIG } = require("../../config/security");
const { TIMEOUTS } = require("../../config/constants");
const { redisOps, REDIS_KEYS } = require("../../config/redis");
const logger = require("../../utils/logger");

class JWTService {
  /**
   * Generate access token
   */
  generateAccessToken(user) {
    try {
      const payload = {
        id: user.id,
        username: user.username,
        role: user.role,
        vip_tier: user.vip_tier,
      };

      const token = jwt.sign(payload, SECURITY_CONFIG.JWT.SECRET, {
        expiresIn: SECURITY_CONFIG.JWT.ACCESS_TOKEN_EXPIRY,
        algorithm: SECURITY_CONFIG.JWT.ALGORITHM,
      });

      return token;
    } catch (error) {
      logger.error("Error generating access token", {
        userId: user.id,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Generate refresh token
   */
  generateRefreshToken(user) {
    try {
      const payload = {
        id: user.id,
        type: "refresh",
        jti: randomUUID(),
      };

      const token = jwt.sign(payload, SECURITY_CONFIG.JWT.SECRET, {
        expiresIn: SECURITY_CONFIG.JWT.REFRESH_TOKEN_EXPIRY,
        algorithm: SECURITY_CONFIG.JWT.ALGORITHM,
      });

      return {
        token,
        jti: payload.jti,
      };
    } catch (error) {
      logger.error("Error generating refresh token", {
        userId: user.id,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Generate both access and refresh tokens
   */
  generateTokenPair(user) {
    const refresh = this.generateRefreshToken(user);

    return {
      accessToken: this.generateAccessToken(user),
      refreshToken: refresh.token,
      refreshTokenJti: refresh.jti,
      expiresIn: SECURITY_CONFIG.JWT.ACCESS_TOKEN_EXPIRY,
    };
  }

  /**
   * Generate password reset token
   */
  generatePasswordResetToken(user) {
    try {
      const payload = {
        id: user.id,
        type: "password_reset",
        jti: randomUUID(),
      };

      const token = jwt.sign(payload, SECURITY_CONFIG.JWT.SECRET, {
        expiresIn: SECURITY_CONFIG.PASSWORD.RESET_TOKEN_EXPIRY,
        algorithm: SECURITY_CONFIG.JWT.ALGORITHM,
      });

      return {
        token,
        jti: payload.jti,
        expiresIn: SECURITY_CONFIG.PASSWORD.RESET_TOKEN_EXPIRY,
        ttlSeconds: TIMEOUTS.PASSWORD_RESET_TTL,
      };
    } catch (error) {
      logger.error("Error generating password reset token", {
        userId: user.id,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Verify token
   */
  verifyToken(token) {
    try {
      const decoded = jwt.verify(token, SECURITY_CONFIG.JWT.SECRET);
      return {
        valid: true,
        decoded,
      };
    } catch (error) {
      if (error.name === "TokenExpiredError") {
        return {
          valid: false,
          error: "TOKEN_EXPIRED",
          message: "توکن منقضی شده است",
        };
      }

      if (error.name === "JsonWebTokenError") {
        return {
          valid: false,
          error: "TOKEN_INVALID",
          message: "توکن نامعتبر است",
        };
      }

      return {
        valid: false,
        error: "TOKEN_ERROR",
        message: error.message,
      };
    }
  }

  /**
   * Decode token without verification (for debugging)
   */
  decodeToken(token) {
    try {
      return jwt.decode(token);
    } catch (error) {
      logger.error("Error decoding token", { error: error.message });
      return null;
    }
  }

  /**
   * Verify password reset token
   */
  verifyPasswordResetToken(token) {
    try {
      const decoded = jwt.verify(token, SECURITY_CONFIG.JWT.SECRET);

      if (decoded.type !== "password_reset" || !decoded.jti) {
        return {
          valid: false,
          error: "TOKEN_INVALID",
          message: "توکن بازیابی نامعتبر است",
        };
      }

      return { valid: true, decoded };
    } catch (error) {
      if (error.name === "TokenExpiredError") {
        return {
          valid: false,
          error: "TOKEN_EXPIRED",
          message: "توکن بازیابی منقضی شده است",
        };
      }

      if (error.name === "JsonWebTokenError") {
        return {
          valid: false,
          error: "TOKEN_INVALID",
          message: "توکن بازیابی نامعتبر است",
        };
      }

      return {
        valid: false,
        error: "TOKEN_ERROR",
        message: error.message,
      };
    }
  }

  /**
   * Refresh access token using refresh token
   */
  async refreshAccessToken(refreshToken) {
    try {
      const verification = this.verifyToken(refreshToken);

      if (!verification.valid) {
        throw new Error(verification.message);
      }

      const { decoded } = verification;

      if (decoded.type !== "refresh") {
        throw new Error("Invalid token type");
      }

      // Check blacklist
      if (decoded.jti) {
        const revoked = await this.isRefreshTokenRevoked(decoded.jti);
        if (revoked) {
          throw new Error("توکن رفرش ابطال شده است");
        }
      }

      // Get user from database
      const User = require("../../models/User");
      const user = await User.findByPk(decoded.id);

      if (!user) {
        throw new Error("User not found");
      }

      // Generate new access token
      const accessToken = this.generateAccessToken(user);

      return {
        accessToken,
        expiresIn: SECURITY_CONFIG.JWT.ACCESS_TOKEN_EXPIRY,
      };
    } catch (error) {
      logger.error("Error refreshing access token", {
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Revoke refresh token (blacklist until expiry)
   */
  async revokeRefreshToken(token) {
    try {
      const decoded = jwt.verify(token, SECURITY_CONFIG.JWT.SECRET);

      if (decoded.type !== "refresh" || !decoded.jti) {
        throw new Error("Invalid refresh token");
      }

      const expiresAtMs = decoded.exp * 1000;
      const ttlSeconds = Math.max(
        0,
        Math.ceil((expiresAtMs - Date.now()) / 1000)
      );

      if (ttlSeconds <= 0) {
        return false;
      }

      await redisOps.setex(
        REDIS_KEYS.REFRESH_BLACKLIST(decoded.jti),
        ttlSeconds,
        "revoked"
      );

      return true;
    } catch (error) {
      logger.error("Error revoking refresh token", {
        error: error.message,
      });
      return false;
    }
  }

  /**
   * Check if refresh token jti is revoked
   */
  async isRefreshTokenRevoked(jti) {
    try {
      return await redisOps.exists(REDIS_KEYS.REFRESH_BLACKLIST(jti));
    } catch (error) {
      logger.error("Error checking refresh blacklist", {
        error: error.message,
      });
      return false;
    }
  }

  /**
   * Get token expiration time
   */
  getTokenExpiration(token) {
    try {
      const decoded = this.decodeToken(token);

      if (!decoded || !decoded.exp) {
        return null;
      }

      return new Date(decoded.exp * 1000);
    } catch (error) {
      logger.error("Error getting token expiration", {
        error: error.message,
      });
      return null;
    }
  }

  /**
   * Check if token is expired
   */
  isTokenExpired(token) {
    try {
      const expiration = this.getTokenExpiration(token);

      if (!expiration) {
        return true;
      }

      return expiration < new Date();
    } catch (error) {
      return true;
    }
  }

  /**
   * Get token remaining time (in seconds)
   */
  getTokenRemainingTime(token) {
    try {
      const expiration = this.getTokenExpiration(token);

      if (!expiration) {
        return 0;
      }

      const now = new Date();
      const remaining = Math.floor((expiration - now) / 1000);

      return Math.max(0, remaining);
    } catch (error) {
      return 0;
    }
  }
}

module.exports = new JWTService();
