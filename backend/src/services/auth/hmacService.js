const crypto = require("crypto");
const { SECURITY_CONFIG } = require("../../config/security");
const { redisOps, REDIS_KEYS } = require("../../config/redis");
const { TIMEOUTS } = require("../../config/constants");
const logger = require("../../utils/logger");

class HMACService {
  /**
   * Generate HMAC signature
   */
  generateSignature(payload, key = SECURITY_CONFIG.HMAC.MASTER_KEY) {
    try {
      return crypto
        .createHmac(SECURITY_CONFIG.HMAC.ALGORITHM, key)
        .update(payload)
        .digest("hex");
    } catch (error) {
      logger.error("Error generating HMAC signature", {
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Verify HMAC signature
   */
  verifySignature(payload, signature, key = SECURITY_CONFIG.HMAC.MASTER_KEY) {
    try {
      const expectedSignature = this.generateSignature(payload, key);

      return crypto.timingSafeEqual(
        Buffer.from(signature, "hex"),
        Buffer.from(expectedSignature, "hex")
      );
    } catch (error) {
      logger.error("Error verifying HMAC signature", {
        error: error.message,
      });
      return false;
    }
  }

  /**
   * Create extension handshake payload
   */
  createExtensionHandshake(extId) {
    try {
      const nonce = crypto.randomUUID();
      const timestamp = Date.now();
      const payload = `${extId}|${nonce}|${timestamp}`;
      const signature = this.generateSignature(payload);

      return {
        extId,
        nonce,
        timestamp,
        signature,
        payload,
      };
    } catch (error) {
      logger.error("Error creating extension handshake", {
        extId,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Verify extension handshake
   */
  async verifyExtensionHandshake(extId, nonce, timestamp, signature) {
    try {
      const now = Date.now();
      const timeDiff = Math.abs(now - timestamp);

      // Check timestamp window
      if (timeDiff > SECURITY_CONFIG.HMAC.TIMESTAMP_WINDOW) {
        logger.logSecurity("HMAC timestamp expired", {
          extId,
          timeDiff,
          maxWindow: SECURITY_CONFIG.HMAC.TIMESTAMP_WINDOW,
        });

        return {
          valid: false,
          reason: "TIMESTAMP_EXPIRED",
          message: "Timestamp outside acceptable window",
        };
      }

      // Check nonce replay
      const nonceKey = REDIS_KEYS.NONCE(nonce);
      
      let nonceExists = false;
      try {
        nonceExists = await redisOps.exists(nonceKey);
      } catch (redisError) {
        logger.error("Redis error during nonce check", {
          extId,
          error: redisError.message,
        });
        // Continue with signature verification even if Redis fails
        // This allows connection when Redis is temporarily unavailable
      }

      if (nonceExists) {
        logger.logSecurity("HMAC nonce replay detected", { extId, nonce });

        return {
          valid: false,
          reason: "NONCE_USED",
          message: "Nonce already used",
        };
      }

      // Verify signature
      const payload = `${extId}|${nonce}|${timestamp}`;
      const isValid = this.verifySignature(payload, signature);

      if (!isValid) {
        logger.logSecurity("HMAC signature verification failed", { extId });

        return {
          valid: false,
          reason: "INVALID_SIGNATURE",
          message: "HMAC signature verification failed",
        };
      }

      // Store nonce to prevent replay
      try {
        await redisOps.setex(nonceKey, TIMEOUTS.NONCE_TTL, "used");
      } catch (redisError) {
        logger.error("Redis error during nonce storage", {
          extId,
          error: redisError.message,
        });
        // Continue even if Redis storage fails - signature is already verified
      }

      logger.logExtension(extId, "HMAC handshake verified");

      return {
        valid: true,
        extId,
        nonce,
        timestamp,
      };
    } catch (error) {
      logger.error("Error verifying extension handshake", {
        extId,
        error: error.message,
        stack: error.stack,
      });

      return {
        valid: false,
        reason: "ERROR",
        message: error.message,
      };
    }
  }

  /**
   * Sign message for extension
   */
  signMessage(message, key = SECURITY_CONFIG.HMAC.MASTER_KEY) {
    try {
      const payload =
        typeof message === "object" ? JSON.stringify(message) : message;
      const timestamp = Date.now();
      const nonce = crypto.randomUUID();

      const signaturePayload = `${payload}|${timestamp}|${nonce}`;
      const signature = this.generateSignature(signaturePayload, key);

      return {
        message,
        timestamp,
        nonce,
        signature,
      };
    } catch (error) {
      logger.error("Error signing message", {
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Verify signed message
   */
  async verifySignedMessage(
    signedMessage,
    key = SECURITY_CONFIG.HMAC.MASTER_KEY
  ) {
    try {
      const { message, timestamp, nonce, signature } = signedMessage;

      // Check timestamp
      const now = Date.now();
      const timeDiff = Math.abs(now - timestamp);

      if (timeDiff > SECURITY_CONFIG.HMAC.TIMESTAMP_WINDOW) {
        return {
          valid: false,
          reason: "TIMESTAMP_EXPIRED",
        };
      }

      // Check nonce
      const nonceKey = REDIS_KEYS.NONCE(nonce);
      const nonceExists = await redisOps.exists(nonceKey);

      if (nonceExists) {
        return {
          valid: false,
          reason: "NONCE_USED",
        };
      }

      // Verify signature
      const payload =
        typeof message === "object" ? JSON.stringify(message) : message;
      const signaturePayload = `${payload}|${timestamp}|${nonce}`;
      const isValid = this.verifySignature(signaturePayload, signature, key);

      if (!isValid) {
        return {
          valid: false,
          reason: "INVALID_SIGNATURE",
        };
      }

      // Store nonce
      await redisOps.setex(nonceKey, TIMEOUTS.NONCE_TTL, "used");

      return {
        valid: true,
        message,
      };
    } catch (error) {
      logger.error("Error verifying signed message", {
        error: error.message,
      });

      return {
        valid: false,
        reason: "ERROR",
      };
    }
  }
}

module.exports = new HMACService();
