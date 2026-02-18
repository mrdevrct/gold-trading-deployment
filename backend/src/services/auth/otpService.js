const { randomInt } = require("crypto");
const { REDIS_KEYS, redisOps } = require("../../config/redis");
const { TIMEOUTS } = require("../../config/constants");
const { SECURITY_CONFIG } = require("../../config/security");
const smsService = require("../notifications/smsService");
const { SMS_CONFIG } = require("../../config/sms");
const OTPCode = require("../../models/OTPCode");
const logger = require("../../utils/logger");

class OTPError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

class OTPService {
  constructor() {
    this.otpSyncPromise = null;
  }

  async ensureOTPTableSynced(force = false) {
    if (this.otpSyncPromise && !force) {
      return this.otpSyncPromise;
    }

    this.otpSyncPromise = OTPCode.sync({ alter: true })
      .then(() => true)
      .catch((error) => {
        logger.warn("OTP table sync failed", { error: error.message });
        this.otpSyncPromise = null;
        throw error;
      });

    return this.otpSyncPromise;
  }

  async persistOTPRecord({
    phone,
    code,
    purpose,
    meta = {},
    resendCount = 1,
    attempts = 0,
    createdAt = Date.now(),
  }) {
    try {
      await this.ensureOTPTableSynced();

      await OTPCode.create({
        phone,
        code,
        purpose,
        user_id: meta.userId || null,
        status: OTPCode.STATUSES.SENT,
        resend_count: resendCount,
        attempts,
        expires_at: new Date(createdAt + TIMEOUTS.OTP_TTL * 1000),
        metadata: meta,
      });
    } catch (error) {
      logger.warn("Failed to persist OTP to database", {
        phone,
        purpose,
        error: error.message,
      });

      const missingTable =
        error?.original?.code === "42P01" ||
        (error.message || "").toLowerCase().includes("otp_codes");

      if (missingTable) {
        try {
          await this.ensureOTPTableSynced(true);
          await OTPCode.create({
            phone,
            code,
            purpose,
            user_id: meta.userId || null,
            status: OTPCode.STATUSES.SENT,
            resend_count: resendCount,
            attempts,
            expires_at: new Date(createdAt + TIMEOUTS.OTP_TTL * 1000),
            metadata: meta,
          });
          return;
        } catch (retryError) {
          logger.warn("Retry to persist OTP after sync failed", {
            phone,
            purpose,
            error: retryError.message,
          });
        }
      }
    }
  }

  async updateOTPRecord(phone, code, purpose, changes = {}, options = {}) {
    try {
      const where = { phone, purpose, ...(code ? { code } : {}) };

      if (options.onlyIfStatus) {
        where.status = options.onlyIfStatus;
      }

      const otpRecord = await OTPCode.findOne({
        where,
        order: [["created_at", "DESC"]],
      });

      if (!otpRecord) return null;

      await otpRecord.update(changes);
      return otpRecord;
    } catch (error) {
      logger.warn("Failed to update OTP record", {
        phone,
        purpose,
        error: error.message,
      });
      return null;
    }
  }

  async markOTPVerified(phone, code, purpose) {
    await this.updateOTPRecord(
      phone,
      code,
      purpose,
      {
        status: OTPCode.STATUSES.VERIFIED,
        verified_at: new Date(),
      },
      { onlyIfStatus: OTPCode.STATUSES.SENT }
    );
  }

  async markOTPExpired(phone, purpose) {
    await this.updateOTPRecord(
      phone,
      null,
      purpose,
      {
        status: OTPCode.STATUSES.EXPIRED,
      },
      { onlyIfStatus: OTPCode.STATUSES.SENT }
    );
  }

  async updateOTPAttempts(phone, code, purpose, attempts, exhausted = false) {
    const changes = { attempts };

    if (exhausted) {
      changes.status = OTPCode.STATUSES.FAILED;
    }

    await this.updateOTPRecord(phone, code, purpose, changes, {
      onlyIfStatus: OTPCode.STATUSES.SENT,
    });
  }

  getCodeLength(length = SECURITY_CONFIG.OTP.CODE_LENGTH || 6) {
    return Math.min(6, Math.max(4, length));
  }

  generateCode(length = SECURITY_CONFIG.OTP.CODE_LENGTH || 6) {
    const finalLength = this.getCodeLength(length);
    const min = 10 ** (finalLength - 1);
    const max = 10 ** finalLength - 1;
    return String(randomInt(min, max + 1));
  }

  buildOTPAttributes(code, purpose) {
    const otpKey = SMS_CONFIG.OTP_PARAM_KEY || "code";
    const attributes = { [otpKey]: code };

    if (SMS_CONFIG.OTP_PURPOSE_PARAM_KEY) {
      attributes[SMS_CONFIG.OTP_PURPOSE_PARAM_KEY] = purpose;
    } else if (SMS_CONFIG.PROVIDER !== "ippanel") {
      attributes.purpose = purpose;
    }

    return attributes;
  }

  async sendOTP(phone, purpose = "login", meta = {}) {
    const key = REDIS_KEYS.OTP(phone, purpose);
    const now = Date.now();
    const existing = await redisOps.get(key);

    if (SECURITY_CONFIG.OTP.SECURITY_ENABLED) {
      // Enforce minimum interval per purpose to avoid blocking register->login flow.
      const lastSentKey = REDIS_KEYS.OTP_LAST_SENT(phone, purpose);
      const lastSentTs = await redisOps.get(lastSentKey);

      if (
        lastSentTs &&
        now - Number(lastSentTs) <
          SECURITY_CONFIG.OTP.MIN_INTERVAL_SECONDS * 1000
      ) {
        logger.logSecurity("OTP send blocked due to min interval", {
          phone,
          purpose,
          lastSentTs,
          cooldownSeconds: SECURITY_CONFIG.OTP.MIN_INTERVAL_SECONDS,
        });
        throw new OTPError(
          "OTP_TOO_FREQUENT",
          "You can request a new OTP after the cooldown."
        );
      }
    }

    if (existing) {
      if (
        SECURITY_CONFIG.OTP.MAX_RESENDS &&
        existing.resendCount >= SECURITY_CONFIG.OTP.MAX_RESENDS
      ) {
        throw new OTPError(
          "OTP_RESEND_LIMIT",
          "OTP resend limit reached for this window"
        );
      }

      if (
        existing.lastSentAt &&
        now - existing.lastSentAt <
          SECURITY_CONFIG.OTP.RESEND_COOLDOWN_SECONDS * 1000
      ) {
        throw new OTPError(
          "OTP_RESEND_COOLDOWN",
          "OTP resend requested too soon"
        );
      }
    }

    const code = this.generateCode();
    const createdAt = existing?.createdAt || now;
    const resendCount = (existing?.resendCount || 0) + 1;

    await redisOps.setex(key, TIMEOUTS.OTP_TTL, {
      code,
      purpose,
      attempts: existing?.attempts || 0,
      resendCount,
      createdAt,
      lastSentAt: now,
      ...meta,
    });

    await this.persistOTPRecord({
      phone,
      code,
      purpose,
      meta,
      resendCount,
      attempts: existing?.attempts || 0,
      createdAt,
    });

    await this.dispatchOTP(phone, code, purpose);
    if (SECURITY_CONFIG.OTP.SECURITY_ENABLED) {
      const lastSentKey = REDIS_KEYS.OTP_LAST_SENT(phone, purpose);
      await redisOps.setex(
        lastSentKey,
        SECURITY_CONFIG.OTP.MIN_INTERVAL_SECONDS,
        now
      );
    }
    return { code }; // code is not exposed to client responses
  }

  async verifyOTP(phone, code, purpose = "login") {
    const key = REDIS_KEYS.OTP(phone, purpose);
    const record = await redisOps.get(key);

    if (!record) {
      await this.markOTPExpired(phone, purpose);
      return { valid: false, reason: "EXPIRED" };
    }

    const defaultCode = SECURITY_CONFIG.OTP.DEFAULT_CODE;
    const isDefaultAllowed =
      SECURITY_CONFIG.OTP.ALLOW_DEFAULT_CODE &&
      defaultCode &&
      String(code) === String(defaultCode);

    const maxAttempts = SECURITY_CONFIG.OTP.MAX_ATTEMPTS || 5;
    const attempts = record.attempts || 0;

    const ageSeconds = Math.floor(
      (Date.now() - (record.createdAt || Date.now())) / 1000
    );
    const remainingTtl = Math.max(1, TIMEOUTS.OTP_TTL - ageSeconds);

    if (attempts >= maxAttempts) {
      await this.updateOTPAttempts(phone, record.code, purpose, attempts, true);
      await redisOps.del(key);
      return { valid: false, reason: "TOO_MANY_ATTEMPTS" };
    }

    if (isDefaultAllowed) {
      await redisOps.del(key);
      await this.markOTPVerified(phone, record.code, purpose);
      return { valid: true, purpose: record.purpose, defaultCode: true };
    }

    if (record.code !== code) {
      const nextAttempts = attempts + 1;
      if (nextAttempts >= maxAttempts) {
        await this.updateOTPAttempts(
          phone,
          record.code,
          purpose,
          nextAttempts,
          true
        );
        await redisOps.del(key);
        return {
          valid: false,
          reason: "TOO_MANY_ATTEMPTS",
          attemptsRemaining: 0,
        };
      }

      await redisOps.setex(key, remainingTtl, {
        ...record,
        attempts: nextAttempts,
      });

      await this.updateOTPAttempts(
        phone,
        record.code,
        purpose,
        nextAttempts,
        false
      );

      return {
        valid: false,
        reason: "INVALID",
        attemptsRemaining: Math.max(0, maxAttempts - nextAttempts),
      };
    }

    if (ageSeconds >= TIMEOUTS.OTP_TTL) {
      await redisOps.del(key);
      await this.markOTPExpired(phone, purpose);
      return { valid: false, reason: "EXPIRED" };
    }

    await redisOps.del(key);
    await this.markOTPVerified(phone, code, purpose);
    return { valid: true, purpose: record.purpose };
  }

  async dispatchOTP(phone, code, purpose) {
    // Try SMS provider first; if not configured, just log
    if (
      SMS_CONFIG.ENABLED &&
      (SMS_CONFIG.OTP_PATTERN_CODE || SMS_CONFIG.LOGIN_PATTERN_CODE)
    ) {
      const patternCode =
        SMS_CONFIG.OTP_PATTERN_CODE || SMS_CONFIG.LOGIN_PATTERN_CODE;

      const smsResult = await smsService.sendPatternMessage({
        code: patternCode,
        recipient: phone,
        attributes: this.buildOTPAttributes(code, purpose),
        lineNumber: SMS_CONFIG.DEFAULT_LINE_NUMBER,
        numberFormat: SMS_CONFIG.NUMBER_FORMAT,
      });

      if (!smsResult.success) {
        logger.warn("OTP SMS send failed", {
          phone,
          purpose,
          result: smsResult,
        });
      }
    } else {
      logger.info("OTP generated (SMS disabled)", { phone, code, purpose });
    }
  }
}

module.exports = new OTPService();
module.exports.OTPError = OTPError;
