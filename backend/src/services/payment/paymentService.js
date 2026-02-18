const { redisClient, REDIS_KEYS } = require("../../config/redis");
const { TIMEOUTS } = require("../../config/constants");
const logger = require("../../utils/logger");

class PaymentService {
  async acquireOrderLock(userId, ttlMs = 5000) {
    try {
      const key = REDIS_KEYS.ORDER_CREATION_LOCK(userId);
      const result = await redisClient.set(
        key,
        "locked",
        "PX",
        ttlMs,
        "NX"
      );
      return result === "OK";
    } catch (error) {
      logger.error("Error acquiring order lock", {
        userId,
        error: error.message,
      });
      return false;
    }
  }

  async releaseOrderLock(userId) {
    try {
      const key = REDIS_KEYS.ORDER_CREATION_LOCK(userId);
      await redisClient.del(key);
    } catch (error) {
      logger.error("Error releasing order lock", {
        userId,
        error: error.message,
      });
    }
  }

  async verifyAndLockPaymentReference(reference, amount, userId) {
    if (!reference) {
      return { valid: false, message: "مرجع پرداخت الزامی است" };
    }

    try {
      const key = REDIS_KEYS.PAYMENT_LOCK(reference);
      const value = JSON.stringify({
        userId,
        amount,
        createdAt: Date.now(),
      });

      const result = await redisClient.set(
        key,
        value,
        "EX",
        TIMEOUTS.PAYMENT_REFERENCE_TTL,
        "NX"
      );

      if (result !== "OK") {
        return {
          valid: false,
          message: "این مرجع پرداخت قبلاً استفاده شده است",
        };
      }

      return { valid: true };
    } catch (error) {
      logger.error("Error verifying payment reference", {
        reference,
        userId,
        error: error.message,
      });
      return { valid: false, message: "خطا در بررسی پرداخت" };
    }
  }

  async releasePaymentReference(reference) {
    if (!reference) return;

    try {
      const key = REDIS_KEYS.PAYMENT_LOCK(reference);
      await redisClient.del(key);
    } catch (error) {
      logger.error("Error releasing payment reference", {
        reference,
        error: error.message,
      });
    }
  }
}

module.exports = new PaymentService();
