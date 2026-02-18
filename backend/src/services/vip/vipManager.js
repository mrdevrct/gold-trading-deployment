const { VIP_TIERS, VIP_REQUIREMENTS } = require("../../config/constants");
const { redisOps, REDIS_KEYS } = require("../../config/redis");
const { calculateVIPTier } = require("../../utils/helpers");
const logger = require("../../utils/logger");

class VIPManagerService {
  /**
   * Calculate user VIP tier based on stats
   */
  async calculateUserVIPTier(userId) {
    try {
      const orderProcessor = require("../order/orderProcessor");

      // Get user order statistics
      const stats = await orderProcessor.getUserOrderStats(userId);

      const totalVolume = stats.total_volume || 0;
      const totalTransactions = stats.total_orders || 0;

      // Calculate VIP tier
      const vipData = calculateVIPTier(
        totalVolume,
        totalTransactions,
        VIP_REQUIREMENTS
      );

      if (!vipData) {
        return {
          tier: null,
          discount: 0,
          isVIP: false,
        };
      }

      logger.info(`User VIP tier calculated`, {
        userId,
        tier: vipData.tier,
        totalVolume,
        totalTransactions,
      });

      return {
        tier: vipData.tier,
        discount: vipData.discount,
        isVIP: true,
        requirements: vipData.requirements,
      };
    } catch (error) {
      logger.error("Error calculating VIP tier", {
        userId,
        error: error.message,
      });
      return {
        tier: null,
        discount: 0,
        isVIP: false,
      };
    }
  }

  /**
   * Update user VIP status
   */
  async updateUserVIPStatus(userId) {
    try {
      const User = require("../../models/User");

      const user = await User.findByPk(userId);

      if (!user) {
        throw new Error("User not found");
      }

      // Calculate new VIP tier
      const vipData = await this.calculateUserVIPTier(userId);

      // Update user
      const previousTier = user.vip_tier;
      user.vip_tier = vipData.tier;
      user.vip_discount = vipData.discount;
      await user.save();

      // Cache VIP status
      await this.cacheVIPStatus(userId, vipData);

      // Check if upgraded
      if (vipData.tier && vipData.tier !== previousTier) {
        logger.info(`User VIP tier upgraded`, {
          userId,
          previousTier,
          newTier: vipData.tier,
        });

        // Send notification
        await this.notifyVIPUpgrade(userId, vipData.tier);
      }

      return vipData;
    } catch (error) {
      logger.error("Error updating VIP status", {
        userId,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Get user VIP status (from cache or calculate)
   */
  async getUserVIPStatus(userId) {
    try {
      // Try to get from cache first
      const cached = await this.getCachedVIPStatus(userId);

      if (cached) {
        return cached;
      }

      // Calculate and cache
      const vipData = await this.calculateUserVIPTier(userId);
      await this.cacheVIPStatus(userId, vipData);

      return vipData;
    } catch (error) {
      logger.error("Error getting VIP status", {
        userId,
        error: error.message,
      });
      return {
        tier: null,
        discount: 0,
        isVIP: false,
      };
    }
  }

  /**
   * Cache VIP status in Redis
   */
  async cacheVIPStatus(userId, vipData) {
    try {
      const key = REDIS_KEYS.VIP_STATUS(userId);
      await redisOps.setex(key, 3600, vipData); // Cache for 1 hour
    } catch (error) {
      logger.error("Error caching VIP status", {
        userId,
        error: error.message,
      });
    }
  }

  /**
   * Get cached VIP status
   */
  async getCachedVIPStatus(userId) {
    try {
      const key = REDIS_KEYS.VIP_STATUS(userId);
      return await redisOps.get(key);
    } catch (error) {
      logger.error("Error getting cached VIP status", {
        userId,
        error: error.message,
      });
      return null;
    }
  }

  /**
   * Invalidate VIP cache
   */
  async invalidateVIPCache(userId) {
    try {
      const key = REDIS_KEYS.VIP_STATUS(userId);
      await redisOps.del(key);
    } catch (error) {
      logger.error("Error invalidating VIP cache", {
        userId,
        error: error.message,
      });
    }
  }

  /**
   * Get VIP requirements for next tier
   */
  getNextTierRequirements(currentTier) {
    const tiers = Object.keys(VIP_TIERS);

    if (!currentTier) {
      return VIP_REQUIREMENTS[VIP_TIERS.BRONZE];
    }

    const currentIndex = tiers.findIndex((t) => VIP_TIERS[t] === currentTier);

    if (currentIndex === -1 || currentIndex === tiers.length - 1) {
      return null; // Already at highest tier
    }

    const nextTier = VIP_TIERS[tiers[currentIndex + 1]];
    return {
      tier: nextTier,
      requirements: VIP_REQUIREMENTS[nextTier],
    };
  }

  /**
   * Get progress to next tier
   */
  async getProgressToNextTier(userId) {
    try {
      const orderProcessor = require("../order/orderProcessor");

      const stats = await orderProcessor.getUserOrderStats(userId);
      const currentVIP = await this.getUserVIPStatus(userId);

      const nextTier = this.getNextTierRequirements(currentVIP.tier);

      if (!nextTier) {
        return {
          isMaxTier: true,
          currentTier: currentVIP.tier,
        };
      }

      const volumeProgress =
        (stats.total_volume / nextTier.requirements.min_volume) * 100;
      const transactionProgress =
        (stats.total_orders / nextTier.requirements.min_transactions) * 100;

      return {
        isMaxTier: false,
        currentTier: currentVIP.tier,
        nextTier: nextTier.tier,
        currentStats: {
          volume: stats.total_volume,
          transactions: stats.total_orders,
        },
        requiredStats: {
          volume: nextTier.requirements.min_volume,
          transactions: nextTier.requirements.min_transactions,
        },
        progress: {
          volume: Math.min(100, volumeProgress.toFixed(2)),
          transactions: Math.min(100, transactionProgress.toFixed(2)),
          overall: Math.min(
            100,
            ((volumeProgress + transactionProgress) / 2).toFixed(2)
          ),
        },
      };
    } catch (error) {
      logger.error("Error getting progress to next tier", {
        userId,
        error: error.message,
      });
      return null;
    }
  }

  /**
   * Get all VIP tiers info
   */
  getAllVIPTiers() {
    return Object.entries(VIP_REQUIREMENTS).map(([tier, requirements]) => ({
      tier,
      requirements: {
        minVolume: requirements.min_volume,
        minTransactions: requirements.min_transactions,
        discount: (requirements.discount * 100).toFixed(1) + "%",
      },
    }));
  }

  /**
   * Notify user about VIP upgrade
   */
  async notifyVIPUpgrade(userId, newTier) {
    try {
      const notificationSocket = require("../websocket/notificationSocket");

      await notificationSocket.sendNotification(userId, {
        type: "vip_upgrade",
        event: "vip_upgrade",
        data: {
          tier: newTier,
          message: `تبریک! شما به سطح VIP ${newTier} ارتقا یافتید`,
          discount: VIP_REQUIREMENTS[newTier].discount,
        },
        timestamp: Date.now(),
      });
    } catch (error) {
      logger.error("Error notifying VIP upgrade", {
        userId,
        newTier,
        error: error.message,
      });
    }
  }

  /**
   * Check and update VIP status after order completion
   */
  async checkVIPUpgradeAfterOrder(userId) {
    try {
      // Invalidate cache
      await this.invalidateVIPCache(userId);

      // Update VIP status
      await this.updateUserVIPStatus(userId);
    } catch (error) {
      logger.error("Error checking VIP upgrade after order", {
        userId,
        error: error.message,
      });
    }
  }
}

module.exports = new VIPManagerService();
