const crypto = require("crypto");

// Security Configuration
const parseIntEnv = (key, fallback) => {
  const value = parseInt(process.env[key], 10);
  return Number.isFinite(value) ? value : fallback;
};

const parseBoolEnv = (key, fallback = false) => {
  const raw = process.env[key];
  if (raw === undefined) return fallback;
  return ["true", "1", "yes"].includes(String(raw).toLowerCase());
};
const requireEnvSecret = (key) => {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required secret env variable: ${key}`);
  }
  return value;
};

const SECURITY_CONFIG = {
  // HMAC Settings
  HMAC: {
    ALGORITHM: "sha256",
    MASTER_KEY: requireEnvSecret("HMAC_MASTER_KEY"),
    TIMESTAMP_WINDOW: 30000, // 30 seconds
    NONCE_TTL: 60, // 60 seconds in Redis
  },

  // JWT Settings
  JWT: {
    SECRET: requireEnvSecret("JWT_SECRET"),
    ACCESS_TOKEN_EXPIRY: "12h",
    REFRESH_TOKEN_EXPIRY: "7d",
    ALGORITHM: "HS256",
  },

  // CSRF Settings
  CSRF: {
    TOKEN_LENGTH: 32,
    TOKEN_EXPIRY: 43200, // 12 hours in seconds
    HEADER_NAME: "x-csrf-token",
    COOKIE_NAME: "csrf_token",
  },

  // Password Hashing
  PASSWORD: {
    SALT_ROUNDS: 12,
    MIN_LENGTH: 8,
    MAX_LENGTH: 128,
    RESET_TOKEN_EXPIRY: "12h",
  },

  // Rate Limiting
  RATE_LIMIT: {
    WINDOW_MS: parseIntEnv("RATE_LIMIT_WINDOW_MS", 900000), // 15 minutes
    MAX_REQUESTS: parseIntEnv("RATE_LIMIT_MAX_REQUESTS", 100),
    MAX_LOGIN_ATTEMPTS: parseIntEnv("RATE_LIMIT_MAX_LOGIN_ATTEMPTS", 5),
    LOGIN_BLOCK_DURATION: parseIntEnv("RATE_LIMIT_LOGIN_BLOCK_SECONDS", 900), // 15 minutes
    MAX_OTP_REQUESTS: parseIntEnv("RATE_LIMIT_MAX_OTP_REQUESTS", 5),
    OTP_REQUEST_WINDOW_MS: parseIntEnv("RATE_LIMIT_OTP_WINDOW_MS", 900000), // 15 minutes
    ORDER_WINDOW_MS: parseIntEnv("RATE_LIMIT_ORDER_WINDOW_MS", 60000), // 1 minute
    ORDER_MAX_REQUESTS: parseIntEnv("RATE_LIMIT_ORDER_MAX_REQUESTS", 10),
    PRICE_WINDOW_MS: parseIntEnv("RATE_LIMIT_PRICE_WINDOW_MS", 1000), // 1 second
    PRICE_MAX_REQUESTS: parseIntEnv("RATE_LIMIT_PRICE_MAX_REQUESTS", 2),
    BAN_FEATURE_ENABLED:
      parseBoolEnv("RATE_LIMIT_BAN_ENABLED", false),
    BAN_TEMP_SECONDS:
      parseIntEnv("RATE_LIMIT_BAN_TEMP_SECONDS", 600), // 10 minutes
    BAN_PERMANENT_AFTER:
      parseIntEnv("RATE_LIMIT_BAN_PERMANENT_AFTER", 3), // offenses
    BAN_OFFENSE_TTL:
      parseIntEnv("RATE_LIMIT_BAN_OFFENSE_TTL", 86400), // 24h window
  },

  // OTP settings
  OTP: {
    CODE_LENGTH: parseIntEnv("OTP_CODE_LENGTH", 6),
    MAX_ATTEMPTS: parseIntEnv("OTP_MAX_ATTEMPTS", 5),
    MAX_RESENDS: parseIntEnv("OTP_MAX_RESENDS", 3),
    RESEND_COOLDOWN_SECONDS: parseIntEnv("OTP_RESEND_INTERVAL_SECONDS", 60),
    DEFAULT_CODE: process.env.OTP_DEFAULT_CODE || null,
    ALLOW_DEFAULT_CODE:
      parseBoolEnv("OTP_ALLOW_DEFAULT_CODE", false),
    // Toggle stricter OTP send interval (set OTP_SECURITY_ENABLED=true to enforce)
    SECURITY_ENABLED:
      parseBoolEnv("OTP_SECURITY_ENABLED", false),
    MIN_INTERVAL_SECONDS: parseIntEnv("OTP_MIN_INTERVAL_SECONDS", 300), // 5 minutes between OTP sends per phone
  },

  // WebSocket Security
  WEBSOCKET: {
    HEARTBEAT_INTERVAL: 30000, // 30 seconds
    CONNECTION_TIMEOUT: 60000, // 60 seconds
    MAX_PAYLOAD_SIZE: 1024 * 1024, // 1MB
  },

  // Extension Security
  EXTENSION: {
    ALLOWED_IDS: process.env.EXTENSION_IDS?.split(",") || [],
    SESSION_EXPIRY: 3600, // 1 hour
    MAX_PRICE_AGE: 15, // 15 seconds
  },

  // User Ban Feature
  USER_BAN: {
    // 0 = غیرفعال, 1 = فعال
    ENABLED: (process.env.ENABLE_USER_BAN || "1") === "1",
  },
};

// HMAC Functions
const hmacService = {
  /**
   * Generate HMAC signature
   * @param {string} payload - Data to sign
   * @param {string} key - Secret key
   * @returns {string} - HMAC signature
   */
  generateSignature(payload, key = SECURITY_CONFIG.HMAC.MASTER_KEY) {
    return crypto
      .createHmac(SECURITY_CONFIG.HMAC.ALGORITHM, key)
      .update(payload)
      .digest("hex");
  },

  /**
   * Verify HMAC signature
   * @param {string} payload - Original data
   * @param {string} signature - Signature to verify
   * @param {string} key - Secret key
   * @returns {boolean} - Verification result
   */
  verifySignature(payload, signature, key = SECURITY_CONFIG.HMAC.MASTER_KEY) {
    const expectedSignature = this.generateSignature(payload, key);
    return crypto.timingSafeEqual(
      Buffer.from(signature),
      Buffer.from(expectedSignature)
    );
  },

  /**
   * Create signed payload for Extension handshake
   * @param {string} extId - Extension ID
   * @param {string} nonce - Unique nonce
   * @param {number} timestamp - Current timestamp
   * @returns {object} - Payload with signature
   */
  createExtensionPayload(extId, nonce, timestamp) {
    const payload = `${extId}|${nonce}|${timestamp}`;
    const signature = this.generateSignature(payload);
    return {
      extId,
      nonce,
      timestamp,
      signature,
      payload,
    };
  },

  /**
   * Verify Extension handshake
   * @param {string} extId - Extension ID
   * @param {string} nonce - Unique nonce
   * @param {number} timestamp - Timestamp
   * @param {string} signature - HMAC signature
   * @returns {object} - Verification result with details
   */
  verifyExtensionHandshake(extId, nonce, timestamp, signature) {
    const now = Date.now();
    const timeDiff = Math.abs(now - timestamp);

    // Check timestamp window
    if (timeDiff > SECURITY_CONFIG.HMAC.TIMESTAMP_WINDOW) {
      return {
        valid: false,
        reason: "TIMESTAMP_EXPIRED",
        message: "Timestamp outside acceptable window",
      };
    }

    // Verify signature
    const payload = `${extId}|${nonce}|${timestamp}`;
    const isValid = this.verifySignature(payload, signature);

    if (!isValid) {
      return {
        valid: false,
        reason: "INVALID_SIGNATURE",
        message: "HMAC signature verification failed",
      };
    }

    return {
      valid: true,
      extId,
      nonce,
      timestamp,
    };
  },
};

// CSRF Token Functions
const csrfService = {
  /**
   * Generate CSRF token
   * @returns {string} - Random CSRF token
   */
  generateToken() {
    return crypto
      .randomBytes(SECURITY_CONFIG.CSRF.TOKEN_LENGTH)
      .toString("hex");
  },

  /**
   * Validate CSRF token
   * @param {string} token - Token to validate
   * @returns {boolean} - Validation result
   */
  validateToken(token) {
    return (
      typeof token === "string" &&
      token.length === SECURITY_CONFIG.CSRF.TOKEN_LENGTH * 2
    );
  },
};

// Random Generation
const randomService = {
  /**
   * Generate secure random string
   * @param {number} length - Length of random string
   * @returns {string} - Random string
   */
  generateRandomString(length = 32) {
    return crypto.randomBytes(length).toString("hex");
  },

  /**
   * Generate UUID v4
   * @returns {string} - UUID
   */
  generateUUID() {
    return crypto.randomUUID();
  },

  /**
   * Generate nonce
   * @returns {string} - Unique nonce
   */
  generateNonce() {
    return this.generateUUID();
  },
};

// Encryption/Decryption (for sensitive data)
const encryptionService = {
  ALGORITHM: "aes-256-gcm",
  KEY: crypto.scryptSync(
    requireEnvSecret("ENCRYPTION_KEY"),
    "salt",
    32
  ),

  /**
   * Encrypt data
   * @param {string} text - Plain text
   * @returns {string} - Encrypted data
   */
  encrypt(text) {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(this.ALGORITHM, this.KEY, iv);

    let encrypted = cipher.update(text, "utf8", "hex");
    encrypted += cipher.final("hex");

    const authTag = cipher.getAuthTag();

    return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted}`;
  },

  /**
   * Decrypt data
   * @param {string} encryptedData - Encrypted data
   * @returns {string} - Decrypted text
   */
  decrypt(encryptedData) {
    const [ivHex, authTagHex, encrypted] = encryptedData.split(":");

    const iv = Buffer.from(ivHex, "hex");
    const authTag = Buffer.from(authTagHex, "hex");

    const decipher = crypto.createDecipheriv(this.ALGORITHM, this.KEY, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(encrypted, "hex", "utf8");
    decrypted += decipher.final("utf8");

    return decrypted;
  },
};

module.exports = {
  SECURITY_CONFIG,
  hmacService,
  csrfService,
  randomService,
  encryptionService,
};
