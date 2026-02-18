const { SystemSetting } = require("../../models");
const { redisOps, REDIS_KEYS } = require("../../config/redis");
const notificationSocket = require("../websocket/notificationSocket");
const logger = require("../../utils/logger");

const DEFAULT_CACHE_TTL = 300; // ثانیه

class TradingStatusService {
  /**
   * دریافت وضعیت سراسری بازار (با کش Redis)
   */
  async getStatus() {
    try {
      const cached = await redisOps.get(REDIS_KEYS.TRADING_STATUS);
      if (cached) return this.normalizeStatus(cached);

      const dbValue = await SystemSetting.get("trading_status");
      const status = this.normalizeStatus(dbValue || this.defaultStatus());

      await redisOps.setex(REDIS_KEYS.TRADING_STATUS, DEFAULT_CACHE_TTL, status);
      return status;
    } catch (error) {
      logger.error("خطا در دریافت وضعیت ترید", { error: error.message });
      return this.defaultStatus();
    }
  }

  /**
   * به‌روزرسانی وضعیت سراسری بازار و کش
   */
  async setStatus({ isOpen, nextOpenAt, reason = null } = {}) {
    const now = new Date();
    const resolvedNextOpenAt = this.resolveNextOpenAt(isOpen, nextOpenAt, now);

    const status = this.normalizeStatus({
      isOpen,
      changedAt: now.toISOString(),
      nextOpenAt: resolvedNextOpenAt ? resolvedNextOpenAt.toISOString() : null,
      reason,
    });

    await SystemSetting.set("trading_status", status, "json", "Global trading status");
    await redisOps.setex(REDIS_KEYS.TRADING_STATUS, DEFAULT_CACHE_TTL, status);

    await this.broadcastStatusChange(status);

    return status;
  }

  /**
   * پیش‌فرض ۹ صبح فردا وقتی بازار بسته می‌شود
   */
  resolveNextOpenAt(isOpen, nextOpenAt, now = new Date()) {
    if (isOpen) {
      // وقتی بازار باز می‌شود، nextOpenAt می‌تواند خالی بماند
      return nextOpenAt ? new Date(nextOpenAt) : null;
    }

    if (nextOpenAt) {
      return new Date(nextOpenAt);
    }

    // ۹ صبح فردا بر اساس تایم‌زون سیستم
    const tomorrow = new Date(now);
    tomorrow.setDate(now.getDate() + 1);
    tomorrow.setHours(9, 0, 0, 0);
    return tomorrow;
  }

  /**
   * وضعیت پیش‌فرض (باز)
   */
  defaultStatus() {
    const now = new Date();
    return this.normalizeStatus({
      isOpen: true,
      changedAt: now.toISOString(),
      nextOpenAt: null,
      reason: null,
    });
  }

  normalizeStatus(status) {
    if (!status) {
      return this.defaultStatus();
    }

    const isOpen =
      status.isOpen !== undefined
        ? status.isOpen
        : status.trading_open !== undefined
        ? status.trading_open
        : status.tradingOpen !== undefined
        ? status.tradingOpen
        : true;

    return {
      ...status,
      isOpen: Boolean(isOpen),
      trading_open:
        status.trading_open !== undefined
          ? status.trading_open
          : status.tradingOpen !== undefined
          ? status.tradingOpen
          : Boolean(isOpen),
      tradingOpen:
        status.tradingOpen !== undefined
          ? status.tradingOpen
          : status.trading_open !== undefined
          ? status.trading_open
          : Boolean(isOpen),
      reason: status.reason ?? null,
    };
  }

  async broadcastStatusChange(status) {
    try {
      await notificationSocket.notifyGlobalTradingStatus(status);
    } catch (error) {
      logger.error("خطا در ارسال وضعیت سراسری ترید", {
        error: error.message,
      });
    }
  }
}

module.exports = new TradingStatusService();
