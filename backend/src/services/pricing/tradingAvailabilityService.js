const { TradingFlag } = require("../../models");
const { PRODUCT_TYPES, TIMEOUTS } = require("../../config/constants");
const { redisOps, REDIS_KEYS } = require("../../config/redis");
const notificationSocket = require("../websocket/notificationSocket");
const logger = require("../../utils/logger");

// TTL کوچک برای کش فلگ‌ها تا تغییرات ادمین سریع بازتاب داده شود
const FLAG_CACHE_TTL = Math.min(TIMEOUTS.PRICE_TTL || 300, 300);

class TradingAvailabilityService {
  /**
   * دریافت مپ فلگ‌ها از کش/دیتابیس
   */
  async getFlagsMap() {
    try {
      const cached = await redisOps.get(REDIS_KEYS.TRADING_FLAGS);
      if (cached) return cached;

      const flags = await TradingFlag.findAll();
      const map = Object.values(PRODUCT_TYPES).reduce((acc, productType) => {
        acc[productType] = true; // پیش‌فرض باز
        return acc;
      }, {});

      flags.forEach((flag) => {
        map[flag.product_type] = flag.is_enabled;
      });

      await redisOps.setex(REDIS_KEYS.TRADING_FLAGS, FLAG_CACHE_TTL, map);

      return map;
    } catch (error) {
      logger.error("خطا در دریافت فلگ‌های ترید", { error: error.message });
      return Object.values(PRODUCT_TYPES).reduce((acc, productType) => {
        acc[productType] = true;
        return acc;
      }, {});
    }
  }

  /**
   * ریست کش فلگ‌ها
   */
  async refreshCache() {
    try {
      const map = await this.getFlagsFromDB();
      await redisOps.setex(REDIS_KEYS.TRADING_FLAGS, FLAG_CACHE_TTL, map);
      return map;
    } catch (error) {
      logger.error("خطا در به‌روزرسانی کش فلگ‌های ترید", {
        error: error.message,
      });
      return null;
    }
  }

  /**
   * ذخیره فلگ جدید/آپدیت فلگ موجود
   */
  async setFlag(productType, isEnabled, { reason = null, updatedBy = null } = {}) {
    try {
      const [flag] = await TradingFlag.findOrCreate({
        where: { product_type: productType },
        defaults: {
          is_enabled: isEnabled,
          reason,
          updated_by: updatedBy,
        },
      });

      flag.is_enabled = isEnabled;
      flag.reason = reason;
      flag.updated_by = updatedBy;
      await flag.save();

      await this.refreshCache();
      await this.broadcastProductStatus(productType, isEnabled, { reason, updatedBy });

      return flag;
    } catch (error) {
      logger.error("خطا در ذخیره فلگ ترید", {
        productType,
        isEnabled,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * دریافت فلگ‌ها همراه جزییات (برای ادمین)
   */
  async getFlagsDetailed() {
    const flags = await TradingFlag.findAll({
      order: [["product_type", "ASC"]],
    });
    const map = await this.getFlagsMap();

    return Object.values(PRODUCT_TYPES).map((productType) => {
      const found = flags.find((f) => f.product_type === productType);
      return {
        product_type: productType,
        is_enabled: map[productType],
        reason: found?.reason || null,
        updated_by: found?.updated_by || null,
        updated_at: found?.updated_at || found?.created_at || null,
      };
    });
  }

  /**
   * محاسبه وضعیت نهایی isAvailable برای یک قیمت
   */
  computeAvailability(productType, priceData, flagsMap = null) {
    const map = flagsMap || {};
    const isEnabledByAdmin =
      map[productType] === undefined ? true : Boolean(map[productType]);

    // اگر قیمت 0 یا سورس‌ها همه 0 باشند، این مقدار بلااستفاده است
    const zeroFromSources =
      priceData && (priceData.value === 0 || priceData.allSourcesZero);
    const hasUsablePrice = priceData && priceData.value > 0;

    const isAvailable = Boolean(isEnabledByAdmin && hasUsablePrice && !zeroFromSources);

    return {
      isAvailable,
      isEnabledByAdmin,
      zeroFromSources: Boolean(zeroFromSources),
      hasUsablePrice: Boolean(hasUsablePrice),
    };
  }

  /**
   * تزریق isAvailable به آبجکت قیمت
   */
  async decoratePrice(productType, priceData, flagsMap = null) {
    if (!priceData) return null;

    const map = flagsMap || (await this.getFlagsMap());
    const { isAvailable } = this.computeAvailability(
      productType,
      priceData,
      map
    );

    return {
      ...priceData,
      isAvailable,
    };
  }

  /**
   * خواندن مستقیم از دیتابیس برای رفرش کش
   */
  async getFlagsFromDB() {
    const flags = await TradingFlag.findAll();
    const map = Object.values(PRODUCT_TYPES).reduce((acc, productType) => {
      acc[productType] = true;
      return acc;
    }, {});

    flags.forEach((flag) => {
      map[flag.product_type] = flag.is_enabled;
    });

    return map;
  }

  async broadcastProductStatus(productType, isEnabled, { reason = null, updatedBy = null } = {}) {
    try {
      await notificationSocket.notifyProductTradingStatus(productType, isEnabled, {
        reason,
        updatedBy,
      });
    } catch (error) {
      logger.error("خطا در ارسال وضعیت ترید محصول", {
        productType,
        error: error.message,
      });
    }
  }
}

module.exports = new TradingAvailabilityService();
