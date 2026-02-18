/* eslint-disable no-console */
/**
 * Clear all stored bans from Redis.
 * - Removes identifiers from `rate:ban:list`
 * - Deletes `rate:ban:<identifier>` and `rate:ban:offense:<identifier>`
 * - As a fallback, scans and deletes any remaining `rate:ban:*` keys
 */

const Redis = require("ioredis");

const isLocalEnvironment = () => {
  const appEnv = (process.env.APP_ENV || "local").trim().toLowerCase();
  return appEnv === "local" || appEnv === "development";
};

const createClient = () => {
  const isLocal = isLocalEnvironment();

  const url = isLocal ? process.env.REDIS_URL : process.env.HOST_REDIS_URL;
  const host = isLocal ? process.env.REDIS_HOST : process.env.HOST_REDIS_HOST;
  const port = isLocal ? process.env.REDIS_PORT : process.env.HOST_REDIS_PORT;
  const username = isLocal ? process.env.REDIS_USERNAME : process.env.HOST_REDIS_USERNAME;
  const password = isLocal ? process.env.REDIS_PASSWORD : process.env.HOST_REDIS_PASSWORD;
  const db = isLocal ? process.env.REDIS_DB : process.env.HOST_REDIS_DB;

  const commonOptions = {
    lazyConnect: true,
    connectTimeout: 2000,
    maxRetriesPerRequest: 1,
    retryStrategy: () => null,
    ...(username ? { username } : {}),
    ...(password ? { password } : {}),
    ...(db ? { db: parseInt(db, 10) || 0 } : {}),
  };

  if (url) {
    return new Redis(url, commonOptions);
  }

  return new Redis(
    {
      host: host || "127.0.0.1",
      port: parseInt(port, 10) || 6379,
      ...(username ? { username } : {}),
      ...(password ? { password } : {}),
      ...(db ? { db: parseInt(db, 10) || 0 } : {}),
    },
    commonOptions
  );
};

const REDIS_KEYS = {
  RATE_BAN: (identifier) => `rate:ban:${identifier}`,
  RATE_BAN_OFFENSE: (identifier) => `rate:ban:offense:${identifier}`,
  RATE_BAN_LIST: "rate:ban:list",
};

async function deleteByScan(redisClient, pattern) {
  let cursor = "0";
  let deleted = 0;

  do {
    // COUNT is best-effort; keep it moderate to avoid blocking Redis.
    const [nextCursor, keys] = await redisClient.scan(cursor, "MATCH", pattern, "COUNT", 500);
    cursor = nextCursor;
    if (keys.length > 0) {
      await redisClient.del(...keys);
      deleted += keys.length;
    }
  } while (cursor !== "0");

  return deleted;
}

async function main() {
  const redisClient = createClient();
  try {
    await redisClient.connect();
    await redisClient.ping();

    const identifiers = await redisClient.smembers(REDIS_KEYS.RATE_BAN_LIST);
    let removedFromList = 0;
    let deletedKeys = 0;

    for (const identifier of identifiers) {
      const banKey = REDIS_KEYS.RATE_BAN(identifier);
      const offenseKey = REDIS_KEYS.RATE_BAN_OFFENSE(identifier);

      deletedKeys += await redisClient.del(banKey);
      deletedKeys += await redisClient.del(offenseKey);

      removedFromList += await redisClient.srem(REDIS_KEYS.RATE_BAN_LIST, identifier);
    }

    // Ensure the list key itself is cleared
    await redisClient.del(REDIS_KEYS.RATE_BAN_LIST);

    // Fallback cleanup for any stray ban keys
    const scanDeletedBan = await deleteByScan(redisClient, "rate:ban:*");
    const scanDeletedRate = await deleteByScan(redisClient, "rate:ban:offense:*");

    console.log(
      JSON.stringify(
        {
          ok: true,
          identifiersFound: identifiers.length,
          removedFromList,
          deletedKeys,
          scanDeletedBan,
          scanDeletedRate,
        },
        null,
        2
      )
    );
  } catch (error) {
    console.error(
      "Failed to clear bans (Redis not reachable?).",
      error?.message || error
    );
    process.exitCode = 1;
  } finally {
    try {
      await redisClient.quit();
    } catch {
      try {
        redisClient.disconnect();
      } catch {
        // ignore
      }
    }
  }
}

main();
