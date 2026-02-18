const { redisOps, REDIS_KEYS } = require("../../config/redis");
const { TIMEOUTS } = require("../../config/constants");
const { isPriceFresh } = require("../../utils/helpers");
const tradingAvailabilityService = require("./tradingAvailabilityService");
const logger = require("../../utils/logger");

const inMemoryCache = {};

class PriceCacheService {
  buildEntry(priceData) {
    return {
      ...priceData,
      timestamp: new Date().toISOString(),
      updatedAt: Date.now(),
    };
  }

  getFreshFromMemory(productType) {
    const data = inMemoryCache[productType];
    if (!data) return null;
    if (!isPriceFresh(data.timestamp, TIMEOUTS.PRICE_TTL)) return null;
    return data;
  }

  async getAllPricesFromRedis() {
    const productTypes = await redisOps.smembers(REDIS_KEYS.PRICE_PRODUCTS);
    if (!Array.isArray(productTypes) || productTypes.length === 0) {
      return {};
    }

    const values = await Promise.all(
      productTypes.map((productType) =>
        redisOps.get(REDIS_KEYS.PRICE_PRODUCT(productType))
      )
    );

    return productTypes.reduce((acc, productType, index) => {
      const entry = values[index];
      if (!entry) return acc;
      if (!isPriceFresh(entry.timestamp, TIMEOUTS.PRICE_TTL)) return acc;
      acc[productType] = entry;
      return acc;
    }, {});
  }

  /**
   * Set price in cache
   */
  async setPrice(productType, priceData) {
    try {
      const entry = this.buildEntry(priceData);

      // Always keep an in-memory copy as fallback
      inMemoryCache[productType] = entry;

      // Store each product independently to avoid full-map read/modify/write hot path.
      await Promise.all([
        redisOps.setex(
          REDIS_KEYS.PRICE_PRODUCT(productType),
          TIMEOUTS.PRICE_TTL,
          entry
        ),
        redisOps.sadd(REDIS_KEYS.PRICE_PRODUCTS, productType),
      ]);

      logger.logPrice(productType, "Price cached", {
        source: priceData.source,
        value: priceData.value,
      });

      return true;
    } catch (error) {
      logger.error("Error setting price in cache", {
        productType,
        error: error.message,
      });

      // Ensure we at least keep the latest price in memory
      if (priceData) {
        inMemoryCache[productType] = this.buildEntry(priceData);
      }

      return false;
    }
  }

  /**
   * Get price from cache
   */
  async getPrice(productType) {
    try {
      const fromRedis = await redisOps.get(REDIS_KEYS.PRICE_PRODUCT(productType));
      const priceData = fromRedis || this.getFreshFromMemory(productType);

      if (fromRedis) {
        inMemoryCache[productType] = fromRedis;
      }

      if (!priceData) {
        return null;
      }

      // Check if price is fresh
      if (!isPriceFresh(priceData.timestamp, TIMEOUTS.PRICE_TTL)) {
        logger.warn("Cached price is stale", {
          productType,
          timestamp: priceData.timestamp,
        });
        return null;
      }

      return await tradingAvailabilityService.decoratePrice(
        productType,
        priceData
      );
    } catch (error) {
      logger.error("Error getting price from cache", {
        productType,
        error: error.message,
      });
      const fallback = inMemoryCache[productType] || null;
      if (!fallback) return null;
      return await tradingAvailabilityService.decoratePrice(
        productType,
        fallback
      );
    }
  }

  /**
   * Get all prices from cache
   */
  async getAllPrices() {
    try {
      const allPrices = await this.getAllPricesFromRedis();
      const flagsMap = await tradingAvailabilityService.getFlagsMap();

      Object.assign(inMemoryCache, allPrices);

      // Merge with in-memory fallback but keep only fresh entries.
      const merged = { ...allPrices };
      for (const [productType, priceData] of Object.entries(inMemoryCache)) {
        if (!merged[productType] && isPriceFresh(priceData.timestamp, TIMEOUTS.PRICE_TTL)) {
          merged[productType] = priceData;
        }
      }

      return this.decorateAllWithAvailability(merged, flagsMap);
    } catch (error) {
      logger.error("Error getting all prices from cache", {
        error: error.message,
      });
      const flagsMap = await tradingAvailabilityService.getFlagsMap();
      const fallback = Object.entries(inMemoryCache).reduce((acc, [productType, priceData]) => {
        if (isPriceFresh(priceData.timestamp, TIMEOUTS.PRICE_TTL)) {
          acc[productType] = priceData;
        }
        return acc;
      }, {});
      return this.decorateAllWithAvailability(fallback, flagsMap);
    }
  }

  /**
   * Set multiple prices at once
   */
  async setMultiplePrices(pricesObject) {
    try {
      const ops = [];
      for (const [productType, priceData] of Object.entries(pricesObject)) {
        const entry = this.buildEntry(priceData);
        inMemoryCache[productType] = entry;
        ops.push(
          redisOps.setex(
            REDIS_KEYS.PRICE_PRODUCT(productType),
            TIMEOUTS.PRICE_TTL,
            entry
          )
        );
        ops.push(redisOps.sadd(REDIS_KEYS.PRICE_PRODUCTS, productType));
      }

      await Promise.all(ops);

      logger.debug("Multiple prices cached", {
        service: "pricing",
        count: Object.keys(pricesObject).length,
      });

      return true;
    } catch (error) {
      logger.error("Error setting multiple prices", {
        error: error.message,
      });
      return false;
    }
  }

  /**
   * Clear price cache
   */
  async clearCache() {
    try {
      const products = await redisOps.smembers(REDIS_KEYS.PRICE_PRODUCTS);
      const keys = (products || []).map((productType) =>
        REDIS_KEYS.PRICE_PRODUCT(productType)
      );
      await Promise.all([
        ...keys.map((key) => redisOps.del(key)),
        redisOps.del(REDIS_KEYS.PRICE_PRODUCTS),
        // Backward compatibility cleanup from old cache format.
        redisOps.del(REDIS_KEYS.PRICE_LATEST),
      ]);
      Object.keys(inMemoryCache).forEach((k) => delete inMemoryCache[k]);

      logger.info("Price cache cleared", { service: "pricing" });
      return true;
    } catch (error) {
      logger.error("Error clearing price cache", {
        error: error.message,
      });
      return false;
    }
  }

  /**
   * Get price age (in seconds)
   */
  async getPriceAge(productType) {
    try {
      const priceData = (await this.getPrice(productType)) || inMemoryCache[productType];

      if (!priceData) {
        return null;
      }

      const now = Date.now();
      const priceTime = new Date(priceData.timestamp).getTime();
      const ageInSeconds = Math.floor((now - priceTime) / 1000);

      return ageInSeconds;
    } catch (error) {
      logger.error("Error getting price age", {
        productType,
        error: error.message,
      });
      return null;
    }
  }

  /**
   * Check if price exists and is fresh
   */
  async isPriceAvailable(productType) {
    try {
      const priceData = await this.getPrice(productType);
      return priceData !== null;
    } catch (error) {
      return false;
    }
  }

  /**
   * Store price history (for analytics)
   */
  async storePriceHistory(productType, priceData) {
    try {
      const key = REDIS_KEYS.PRICE_HISTORY(productType);

      const historyEntry = {
        ...priceData,
        timestamp: new Date().toISOString(),
      };

      // Store in list (keep last 100 entries)
      await redisOps.lpush(key, historyEntry);

      // Note: In production, trim the list to keep only recent entries
      // await redisClient.ltrim(key, 0, 99);

      return true;
    } catch (error) {
      logger.error("Error storing price history", {
        productType,
        error: error.message,
      });
      return false;
    }
  }

  /**
   * Get price by source
   */
  async getPriceBySource(productType, source) {
    try {
      const key = REDIS_KEYS.PRICE_SOURCE(source, productType);
      const priceData = await redisOps.get(key);

      return priceData;
    } catch (error) {
      logger.error("Error getting price by source", {
        productType,
        source,
        error: error.message,
      });
      return null;
    }
  }

  /**
   * Set price for specific source
   */
  async setPriceBySource(productType, source, priceData) {
    try {
      const key = REDIS_KEYS.PRICE_SOURCE(source, productType);

      const data = {
        ...priceData,
        source,
        timestamp: new Date().toISOString(),
      };

      await redisOps.setex(key, TIMEOUTS.PRICE_TTL, data);

      return true;
    } catch (error) {
      logger.error("Error setting price by source", {
        productType,
        source,
        error: error.message,
      });
      return false;
    }
  }

  /**
   * تزریق isAvailable برای همه قیمت‌ها با یک مپ آماده
   */
  async decorateAllWithAvailability(prices, flagsMap) {
    const result = {};

    for (const [productType, priceData] of Object.entries(prices || {})) {
      const decorated = await tradingAvailabilityService.decoratePrice(
        productType,
        priceData,
        flagsMap
      );
      if (decorated) {
        result[productType] = decorated;
      }
    }

    return result;
  }
}

module.exports = new PriceCacheService();
