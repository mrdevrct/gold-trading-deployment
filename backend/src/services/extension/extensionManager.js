const { redisOps, REDIS_KEYS, redisClient } = require("../../config/redis");
const { TIMEOUTS } = require("../../config/constants");
const logger = require("../../utils/logger");

class ExtensionManagerService {
  /**
   * Register extension
   */
  async registerExtension(extId, metadata = {}) {
    try {
      const sessionKey = REDIS_KEYS.EXTENSION_SESSION(extId);

      const sessionData = {
        extId,
        registeredAt: Date.now(),
        lastActivity: Date.now(),
        status: "active",
        ...metadata,
      };

      await redisOps.setex(sessionKey, TIMEOUTS.SESSION_TTL, sessionData);

      // Keep active list deduplicated
      await redisOps.lrem(REDIS_KEYS.EXTENSION_ACTIVE, 0, extId);
      await redisOps.lpush(REDIS_KEYS.EXTENSION_ACTIVE, extId);

      logger.logExtension(extId, "Extension registered", metadata);

      return true;
    } catch (error) {
      logger.error("Error registering extension", {
        extId,
        error: error.message,
      });
      return false;
    }
  }

  /**
   * Unregister extension
   */
  async unregisterExtension(extId) {
    try {
      const sessionKey = REDIS_KEYS.EXTENSION_SESSION(extId);
      await redisOps.del(sessionKey);

      // Remove from active list
      await redisOps.lrem(REDIS_KEYS.EXTENSION_ACTIVE, 0, extId);

      logger.logExtension(extId, "Extension unregistered");

      return true;
    } catch (error) {
      logger.error("Error unregistering extension", {
        extId,
        error: error.message,
      });
      return false;
    }
  }

  /**
   * Update extension activity
   */
  async updateActivity(extId) {
    try {
      const sessionKey = REDIS_KEYS.EXTENSION_SESSION(extId);
      const session = await redisOps.get(sessionKey);

      if (!session) {
        return false;
      }

      session.lastActivity = Date.now();
      await redisOps.setex(sessionKey, TIMEOUTS.SESSION_TTL, session);

      return true;
    } catch (error) {
      logger.error("Error updating extension activity", {
        extId,
        error: error.message,
      });
      return false;
    }
  }

  /**
   * Get extension info
   */
  async getExtensionInfo(extId) {
    try {
      const sessionKey = REDIS_KEYS.EXTENSION_SESSION(extId);
      const session = await redisOps.get(sessionKey);

      return session;
    } catch (error) {
      logger.error("Error getting extension info", {
        extId,
        error: error.message,
      });
      return null;
    }
  }

  /**
   * Get all active extensions
   */
  async getActiveExtensions() {
    try {
      // Get all extension IDs from the list
      const extIds = await redisClient.lrange(
        REDIS_KEYS.EXTENSION_ACTIVE,
        0,
        -1
      );

      const extensions = [];
      const seen = new Set();

      for (const extId of extIds) {
        if (seen.has(extId)) {
          continue;
        }
        seen.add(extId);
        const info = await this.getExtensionInfo(extId);
        if (info) {
          extensions.push(info);
        } else {
          // Clean up stale id with missing session
          await redisOps.lrem(REDIS_KEYS.EXTENSION_ACTIVE, 0, extId);
        }
      }

      return extensions;
    } catch (error) {
      logger.error("Error getting active extensions", {
        error: error.message,
      });
      return [];
    }
  }

  /**
   * Check if extension is active
   */
  async isExtensionActive(extId) {
    try {
      const info = await this.getExtensionInfo(extId);
      return info !== null;
    } catch (error) {
      return false;
    }
  }

  /**
   * Get extension health status
   */
  async getExtensionHealth(extId) {
    try {
      const info = await this.getExtensionInfo(extId);

      if (!info) {
        return {
          healthy: false,
          status: "offline",
        };
      }

      const now = Date.now();
      const timeSinceActivity = now - info.lastActivity;
      const isHealthy = timeSinceActivity < TIMEOUTS.EXTENSION_HEARTBEAT * 2000;

      return {
        healthy: isHealthy,
        status: isHealthy ? "online" : "stale",
        lastActivity: info.lastActivity,
        timeSinceActivity: Math.floor(timeSinceActivity / 1000),
      };
    } catch (error) {
      logger.error("Error getting extension health", {
        extId,
        error: error.message,
      });
      return {
        healthy: false,
        status: "error",
      };
    }
  }

  /**
   * Get all extensions health
   */
  async getAllExtensionsHealth() {
    try {
      const extensions = await this.getActiveExtensions();

      const healthStatuses = await Promise.all(
        extensions.map(async (ext) => ({
          extId: ext.extId,
          health: await this.getExtensionHealth(ext.extId),
          info: ext,
        }))
      );

      return healthStatuses;
    } catch (error) {
      logger.error("Error getting all extensions health", {
        error: error.message,
      });
      return [];
    }
  }

  /**
   * Cleanup stale extensions
   */
  async cleanupStaleExtensions() {
    try {
      const extensions = await this.getActiveExtensions();
      let cleanedCount = 0;

      for (const ext of extensions) {
        const health = await this.getExtensionHealth(ext.extId);

        if (!health.healthy) {
          await this.unregisterExtension(ext.extId);
          cleanedCount++;
        }
      }

      if (cleanedCount > 0) {
        logger.info(`Cleaned up ${cleanedCount} stale extensions`);
      }

      return cleanedCount;
    } catch (error) {
      logger.error("Error cleaning up stale extensions", {
        error: error.message,
      });
      return 0;
    }
  }

  /**
   * Start cleanup interval
   */
  startCleanupInterval(intervalMs = 60000) {
    this.cleanupInterval = setInterval(() => {
      this.cleanupStaleExtensions();
    }, intervalMs);

    logger.info("Extension cleanup interval started");
  }

  /**
   * Stop cleanup interval
   */
  stopCleanupInterval() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      logger.info("Extension cleanup interval stopped");
    }
  }
}

module.exports = new ExtensionManagerService();
