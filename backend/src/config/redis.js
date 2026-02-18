const Redis = require("ioredis");
const logger = require("../utils/logger");

const normalizeEnvValue = (value) => {
  if (value === undefined || value === null) return undefined;

  let trimmed = String(value).trim();
  if (!trimmed) return undefined;

  // Some hosts URL-encode quotes, so "" becomes %22%22 (or '' -> %27%27).
  const looksLikeEncodedQuotes =
    (trimmed.startsWith("%22") && trimmed.endsWith("%22")) ||
    (trimmed.startsWith("%27") && trimmed.endsWith("%27"));
  if (looksLikeEncodedQuotes) {
    try {
      trimmed = decodeURIComponent(trimmed).trim();
    } catch {
      // Keep original if decoding fails.
    }
  }

  const startsWithDouble = trimmed.startsWith('"') && trimmed.endsWith('"');
  const startsWithSingle = trimmed.startsWith("'") && trimmed.endsWith("'");

  if (startsWithDouble || startsWithSingle) {
    trimmed = trimmed.slice(1, -1).trim();
    if (!trimmed) return undefined;
  }

  // Common "empty string" representations when env files keep quotes literally.
  if (
    trimmed === '""' ||
    trimmed === "''" ||
    trimmed === "%22%22" ||
    trimmed === "%27%27"
  ) {
    return undefined;
  }

  return trimmed;
};

const isPubSubCommand = (command) => {
  const name = String(command?.name || "").toLowerCase();
  return (
    name === "subscribe" ||
    name === "psubscribe" ||
    name === "unsubscribe" ||
    name === "punsubscribe" ||
    name === "publish"
  );
};

let pubSubAclWarningLogged = false;

const isRedisNoPermError = (err) => {
  const message = (err?.message || "").toUpperCase();
  return message.includes("NOPERM") || message.includes("NO PERMISSIONS");
};

const shouldReconnectOnRedisError = (err) => {
  const message = (err?.message || "").toUpperCase();

  // Auth/ACL problems won't be fixed by reconnecting.
  if (
    isRedisNoPermError(err) ||
    message.includes("NOAUTH") ||
    message.includes("WRONGPASS")
  ) {
    return false;
  }

  // Recommended by ioredis docs for transient reply errors.
  return (
    message.includes("READONLY") ||
    message.includes("LOADING") ||
    message.includes("CLUSTERDOWN") ||
    message.includes("TRYAGAIN") ||
    message.includes("MASTERDOWN")
  );
};

/**
 * Helper function to determine if we're in local/development environment
 * @returns {boolean} true if local/development, false if hosted
 */
const isLocalEnvironment = () => {
  const appEnv = (process.env.APP_ENV || "local").trim().toLowerCase();
  return appEnv === "local" || appEnv === "development";
};

/**
 * Get Redis configuration based on APP_ENV
 * @returns {object} Redis configuration object
 */
const getRedisConfig = () => {
  const isLocal = isLocalEnvironment();

  return {
    url: isLocal
      ? normalizeEnvValue(process.env.REDIS_URL)
      : normalizeEnvValue(process.env.HOST_REDIS_URL),
    host: isLocal
      ? normalizeEnvValue(process.env.REDIS_HOST) || "localhost"
      : normalizeEnvValue(process.env.HOST_REDIS_HOST) ||
        "gold-trading-redis.apps.teh2.abrhapaas.com",
    port: isLocal
      ? parseInt(normalizeEnvValue(process.env.REDIS_PORT), 10) || 6379
      : parseInt(normalizeEnvValue(process.env.HOST_REDIS_PORT), 10) || 6379,
    username: isLocal
      ? normalizeEnvValue(process.env.REDIS_USERNAME)
      : normalizeEnvValue(process.env.HOST_REDIS_USERNAME),
    password: isLocal
      ? normalizeEnvValue(process.env.REDIS_PASSWORD)
      : normalizeEnvValue(process.env.HOST_REDIS_PASSWORD),
    db: isLocal
      ? parseInt(normalizeEnvValue(process.env.REDIS_DB), 10) || 0
      : parseInt(normalizeEnvValue(process.env.HOST_REDIS_DB), 10) || 0,
    pubSubEnabled:
      process.env.REDIS_PUBSUB_ENABLED === undefined
        ? true
        : process.env.REDIS_PUBSUB_ENABLED === "true",
  };
};

const createRedisClient = (overrides = {}) => {
  const redisConfig = getRedisConfig();
  const redisUrl = redisConfig.url;
  const useTls = redisUrl?.startsWith("rediss://");

  const commonOptions = {
    retryStrategy: (times) => Math.min(times * 200, 5000),
    reconnectOnError: (err) => {
      if (isRedisNoPermError(err) && isPubSubCommand(err?.command)) {
        if (!pubSubAclWarningLogged) {
          pubSubAclWarningLogged = true;
          logger.warn(
            "⚠️ Redis pub/sub permission denied (ACL) - disabling pub/sub",
            {
              error: err.message,
              command: err.command,
            }
          );
        }
        return false;
      }

      const shouldReconnect = shouldReconnectOnRedisError(err);
      if (shouldReconnect) {
        logger.warn("⚠️ Redis reconnect on transient error", {
          error: err.message,
          command: err.command,
        });
      }
      return shouldReconnect;
    },
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    lazyConnect: false,
    ...(useTls && { tls: { rejectUnauthorized: false } }),
    ...overrides,
  };

  if (redisUrl) {
    return new Redis(redisUrl, {
      ...commonOptions,
      ...(redisConfig.username && { username: redisConfig.username }),
      ...(redisConfig.password && { password: redisConfig.password }),
    });
  }

  return new Redis(
    {
      host: redisConfig.host,
      port: redisConfig.port,
      username: redisConfig.username,
      password: redisConfig.password,
      db: redisConfig.db,
    },
    commonOptions
  );
};

const redisConfig = getRedisConfig();
const redisClient = createRedisClient();
const redisPubClient = redisConfig.pubSubEnabled ? createRedisClient() : null;
const redisSubClient = redisConfig.pubSubEnabled ? createRedisClient() : null;
const redisBlockingClient = createRedisClient();

// Event handlers
redisClient.on("connect", () => {
  logger.info("✅ Redis client connected");
});

redisClient.on("error", (err) => {
  if (isRedisNoPermError(err) && isPubSubCommand(err?.command)) {
    if (!pubSubAclWarningLogged) {
      pubSubAclWarningLogged = true;
      logger.warn(
        "⚠️ Redis pub/sub permission denied (ACL) - disabling pub/sub",
        {
          error: err.message,
          command: err.command,
        }
      );
    }
    return;
  }
  logger.error("❌ Redis client error:", err);
});

redisClient.on("ready", () => {
  logger.info("✅ Redis client ready");
});

const attachCommonListeners = (client, label) => {
  client.on("connect", () => logger.info(`✅ ${label} connected`));
  client.on("ready", () => logger.info(`✅ ${label} ready`));
  client.on("error", (error) => {
    if (isRedisNoPermError(error) && isPubSubCommand(error?.command)) {
      if (!pubSubAclWarningLogged) {
        pubSubAclWarningLogged = true;
        logger.warn(
          "⚠️ Redis pub/sub permission denied (ACL) - disabling pub/sub",
          { error: error.message, command: error.command }
        );
      }
      return;
    }
    logger.error(`❌ ${label} error: ${error.message}`);
  });
  client.on("end", () =>
    logger.warn(`⚠️ ${label} connection closed, attempting to reconnect`)
  );
};

if (redisPubClient) {
  attachCommonListeners(redisPubClient, "Redis Pub client");
}
if (redisSubClient) {
  attachCommonListeners(redisSubClient, "Redis Sub client");
}
if (redisBlockingClient) {
  attachCommonListeners(redisBlockingClient, "Redis Blocking client");
}

const subscribedChannels = new Set();
const channelCallbacks = new Map(); // channel -> Set<callback>
let pubSubPermanentlyDisabled = false;

const ensureSubMessageListener = () => {
  if (!redisSubClient) return;
  if (redisSubClient.__messageListenerAttached) return;
  redisSubClient.__messageListenerAttached = true;

  redisSubClient.on("message", (channel, message) => {
    const callbacks = channelCallbacks.get(channel);
    if (!callbacks || callbacks.size === 0) return;

    let parsedMessage = message;
    try {
      parsedMessage = JSON.parse(message);
    } catch {
      // Keep as string.
    }

    callbacks.forEach((cb) => {
      try {
        cb(parsedMessage);
      } catch (callbackError) {
        logger.error("Redis SUB message handler error", {
          error: callbackError.message,
          channel,
        });
      }
    });
  });
};

// Redis key patterns
const REDIS_KEYS = {
  // Price keys
  PRICE_LATEST: "price:latest",
  PRICE_PRODUCT: (productType) => `price:product:${productType}`,
  PRICE_PRODUCTS: "price:products",
  PRICE_HISTORY: (productType) => `price:history:${productType}`,
  PRICE_SOURCE: (source, productType) =>
    `price:source:${source}:${productType}`,

  // CSRF tokens
  CSRF_TOKEN: (userId) => `csrf:${userId}`,

  // Nonce for replay attack prevention
  NONCE: (nonce) => `nonce:${nonce}`,

  // Extension session
  EXTENSION_SESSION: (extId) => `ext:session:${extId}`,
  EXTENSION_ACTIVE: "ext:active",

  // Order queue
  ORDER_QUEUE: "order:queue",
  ORDER_PROCESSING: (orderId) => `order:processing:${orderId}`,
  ORDER_CREATION_LOCK: (userId) => `order:create:lock:${userId}`,

  // Rate limiting
  RATE_LIMIT: (identifier) => `rate:${identifier}`,
  RATE_BAN: (identifier) => `rate:ban:${identifier}`,
  RATE_BAN_OFFENSE: (identifier) => `rate:ban:offense:${identifier}`,
  RATE_BAN_LIST: "rate:ban:list",

  // User session
  USER_SESSION: (userId) => `session:${userId}`,

  // VIP cache
  VIP_STATUS: (userId) => `vip:status:${userId}`,

  // Notification queue
  NOTIFICATION_QUEUE: (userId) => `notif:queue:${userId}`,
  // OTP
  OTP: (phone, purpose = "login") => `otp:${purpose}:${phone}`,
  OTP_LAST_SENT: (phone, purpose = "global") => `otp:last:${phone}:${purpose}`,

  // Password reset
  PASSWORD_RESET: (tokenId) => `pwdreset:${tokenId}`,

  // Token blacklist
  REFRESH_BLACKLIST: (jti) => `refresh:blacklist:${jti}`,

  // Payment reference lock
  PAYMENT_LOCK: (reference) => `payment:ref:${reference}`,

  // Trading availability
  TRADING_FLAGS: "trading:flags",
  TRADING_STATUS: "trading:status",
};

// Redis operations helper
const redisOps = {
  // Set with expiry
  async setex(key, seconds, value) {
    try {
      const serialized =
        typeof value === "object" ? JSON.stringify(value) : value;
      await redisClient.setex(key, seconds, serialized);
      return true;
    } catch (error) {
      logger.error(`Redis SETEX error for key ${key}:`, error);
      return false;
    }
  },

  // Set without expiry
  async set(key, value) {
    try {
      const serialized =
        typeof value === "object" ? JSON.stringify(value) : value;
      await redisClient.set(key, serialized);
      return true;
    } catch (error) {
      logger.error(`Redis SET error for key ${key}:`, error);
      return false;
    }
  },

  // Get and parse
  async get(key) {
    try {
      const value = await redisClient.get(key);
      if (!value) return null;

      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    } catch (error) {
      logger.error(`Redis GET error for key ${key}:`, error);
      return null;
    }
  },

  // Delete key
  async del(key) {
    try {
      await redisClient.del(key);
      return true;
    } catch (error) {
      logger.error(`Redis DEL error for key ${key}:`, error);
      return false;
    }
  },

  // Check if key exists
  async exists(key) {
    try {
      const result = await redisClient.exists(key);
      return result === 1;
    } catch (error) {
      logger.error(`Redis EXISTS error for key ${key}:`, error);
      return false;
    }
  },

  // Push to list
  async lpush(key, value) {
    try {
      const serialized =
        typeof value === "object" ? JSON.stringify(value) : value;
      await redisClient.lpush(key, serialized);
      return true;
    } catch (error) {
      logger.error(`Redis LPUSH error for key ${key}:`, error);
      return false;
    }
  },

  // Remove from list
  async lrem(key, count, value) {
    try {
      const serialized =
        typeof value === "object" ? JSON.stringify(value) : value;
      await redisClient.lrem(key, count, serialized);
      return true;
    } catch (error) {
      logger.error(`Redis LREM error for key ${key}:`, error);
      return false;
    }
  },

  // Pop from list (blocking)
  async brpop(key, timeout = 0) {
    try {
      const client = redisBlockingClient || redisClient;
      const result = await client.brpop(key, timeout);
      if (!result) return null;

      const [, value] = result;
      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    } catch (error) {
      logger.error(`Redis BRPOP error for key ${key}:`, error);
      return null;
    }
  },

  // Non-blocking RPOP
  async rpop(key) {
    try {
      const value = await redisClient.rpop(key);
      if (!value) return null;

      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    } catch (error) {
      logger.error(`Redis RPOP error for key ${key}:`, error);
      return null;
    }
  },

  // Publish message
  async publish(channel, message) {
    if (pubSubPermanentlyDisabled) return false;

    try {
      if (!redisPubClient) {
        return false;
      }
      const serialized =
        typeof message === "object" ? JSON.stringify(message) : message;
      await redisPubClient.publish(channel, serialized);
      return true;
    } catch (error) {
      if (isRedisNoPermError(error)) {
        pubSubPermanentlyDisabled = true;
        if (!pubSubAclWarningLogged) {
          pubSubAclWarningLogged = true;
          logger.warn(
            "Redis pub/sub permission denied (ACL) - pub/sub disabled",
            {
              channel,
              error: error.message,
            }
          );
        }
        return false;
      }
      logger.error(`Redis PUBLISH error for channel ${channel}:`, error);
      return false;
    }
  },

  // Subscribe to channel
  async subscribe(channel, callback) {
    const redisConfig = getRedisConfig();
    if (!redisConfig.pubSubEnabled) return false;
    if (pubSubPermanentlyDisabled) return false;

    ensureSubMessageListener();

    if (!channelCallbacks.has(channel)) {
      channelCallbacks.set(channel, new Set());
    }
    channelCallbacks.get(channel).add(callback);

    if (subscribedChannels.has(channel)) return true;

    if (!redisSubClient) return false;

    try {
      await redisSubClient.subscribe(channel);
      subscribedChannels.add(channel);
      return true;
    } catch (error) {
      channelCallbacks.get(channel)?.delete(callback);

      if (isRedisNoPermError(error)) {
        pubSubPermanentlyDisabled = true;
        if (!pubSubAclWarningLogged) {
          pubSubAclWarningLogged = true;
          logger.warn(
            "Redis pub/sub permission denied (ACL) - pub/sub disabled",
            { channel, error: error.message, command: error.command }
          );
        }
        return false;
      }

      logger.error(`Redis SUBSCRIBE error for channel ${channel}:`, error);
      return false;
    }
  },

  // Increment with expiry
  async incrWithExpiry(key, ttl) {
    try {
      const value = await redisClient.incr(key);
      if (value === 1) {
        await redisClient.expire(key, ttl);
      }
      return value;
    } catch (error) {
      logger.error(`Redis INCR error for key ${key}:`, error);
      return null;
    }
  },

  // Get TTL
  async ttl(key) {
    try {
      return await redisClient.ttl(key);
    } catch (error) {
      logger.error(`Redis TTL error for key ${key}:`, error);
      return -1;
    }
  },

  // Set operations
  async sadd(key, value) {
    try {
      await redisClient.sadd(key, value);
      return true;
    } catch (error) {
      logger.error(`Redis SADD error for key ${key}:`, error);
      return false;
    }
  },

  async smembers(key) {
    try {
      return await redisClient.smembers(key);
    } catch (error) {
      logger.error(`Redis SMEMBERS error for key ${key}:`, error);
      return [];
    }
  },

  async srem(key, value) {
    try {
      await redisClient.srem(key, value);
      return true;
    } catch (error) {
      logger.error(`Redis SREM error for key ${key}:`, error);
      return false;
    }
  },

  // Acquire lock
  async acquireLock(key, ttl = 5000) {
    try {
      // SET key value NX PX ttl
      // NX: Only set if not exists
      // PX: Expiry in milliseconds
      const result = await redisClient.set(key, "LOCKED", "NX", "PX", ttl);
      return result === "OK";
    } catch (error) {
      logger.error(`Redis acquireLock error for key ${key}:`, error);
      return false;
    }
  },

  // Release lock
  async releaseLock(key) {
    try {
      await redisClient.del(key);
      return true;
    } catch (error) {
      logger.error(`Redis releaseLock error for key ${key}:`, error);
      return false;
    }
  },
};

// Close connections
const closeConnections = async () => {
  const safeQuit = async (client, label) => {
    if (!client) return;
    try {
      // Check if client is already closed or disconnected to avoid errors
      if (["end", "close"].includes(client.status)) {
        return;
      }
      await client.quit();
      logger.info(`✅ ${label} connection closed`);
    } catch (error) {
      // Ignore "Connection is closed" errors as they are expected during cleanup handling
      if (error.message && error.message.includes("Connection is closed")) {
        return;
      }
      logger.error(`❌ Error closing ${label} connection:`, error);
    }
  };

  await safeQuit(redisClient, "Redis Client");
  await safeQuit(redisPubClient, "Redis Pub Client");
  await safeQuit(redisSubClient, "Redis Sub Client");
  await safeQuit(redisBlockingClient, "Redis Blocking Client");
};

module.exports = {
  redisClient,
  redisPubClient,
  redisSubClient,
  redisBlockingClient,
  REDIS_KEYS,
  redisOps,
  closeConnections,
};
