const extensionManager = require("./extensionManager");
const tradingStatusService = require("../trading/tradingStatusService");
const notificationSocket = require("../websocket/notificationSocket");
const { SystemSetting } = require("../../models");
const { NOTIFICATION_TYPES } = require("../../config/constants");
const logger = require("../../utils/logger");

class ExtensionMonitorService {
  constructor() {
    this.interval = null;
    this.lastNoExtensionAlertAt = null;
    this.lastAutoCloseKey =
      process.env.LAST_AUTO_CLOSE_ON_NO_EXTENSION || "LAST_AUTO_CLOSE_ON_NO_EXTENSION";
  }

  /**
   * شروع پایش سلامت اکستنشن‌ها
   */
  start(intervalMs = 60000) {
    if (this.interval) {
      clearInterval(this.interval);
    }

    this.interval = setInterval(() => {
      this.checkExtensionsHealth();
    }, intervalMs);

    logger.info(
      `✅ Extension monitor started (interval=${intervalMs / 1000}s)`
    );
  }

  /**
   * توقف پایش سلامت اکستنشن‌ها
   */
  stop() {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
      logger.info("✅ Extension monitor stopped");
    }
  }

  /**
   * بررسی سلامت اکستنشن‌ها و اقدام در صورت نبود اکستنشن سالم
   */
  async checkExtensionsHealth() {
    try {
      const allHealth = await extensionManager.getAllExtensionsHealth();
      const healthy = allHealth.filter((h) => h.health?.healthy);

      if (healthy.length === 0) {
        logger.warn("⚠️ No healthy extensions detected");

        const cooldownMinutes =
          (await SystemSetting.get("NO_EXTENSION_ALERT_COOLDOWN_MINUTES")) ||
          10; // پیش‌فرض ۱۰ دقیقه
        const cooldownMs = cooldownMinutes * 60 * 1000;
        const now = Date.now();
        const canAlert =
          !this.lastNoExtensionAlertAt ||
          now - this.lastNoExtensionAlertAt >= cooldownMs;

        if (!canAlert) {
          logger.info(
            "⏳ Skipping alert/auto-close due to cooldown for no extensions"
          );
          return;
        }

        await this.sendAdminAlert();
        this.lastNoExtensionAlertAt = now;

        const autoClose = await this.shouldAutoClose();

        if (autoClose) {
          await this.autoCloseTrading();
        }
      } else {
        await this.maybeAutoReopenTrading();
      }
    } catch (error) {
      logger.error("❌ Error in extension monitor", { error: error.message });
    }
  }

  /**
   * ارسال هشدار به ادمین‌ها از طریق وب‌سوکت (broadcast)
   */
  async sendAdminAlert() {
    const notification = {
      type: NOTIFICATION_TYPES.SYSTEM_ALERT,
      event: "system_alert",
      data: {
        title: "Extension Health Alert",
        message: "هیچ اکستنشن فعالی شناسایی نشد",
        timestamp: Date.now(),
      },
    };

    notificationSocket.broadcast(notification);
  }

  /**
   * تشخیص فعال بودن بستن خودکار (اولویت با .env سپس SystemSetting)
   */
  async shouldAutoClose() {
    // اولویت با ENV (اگر ست شده باشد)
    const envValue = process.env.AUTO_CLOSE_ON_NO_EXTENSION;
    if (envValue !== undefined) {
      const normalized = String(envValue).toLowerCase();
      return normalized === "true" || normalized === "1" || normalized === "yes";
    }

    // در غیر این صورت از SystemSetting
    return (await SystemSetting.get("AUTO_CLOSE_ON_NO_EXTENSION")) === true;
  }

  /**
   * بستن خودکار معاملات در صورت نبود اکستنشن سالم
   */
  async autoCloseTrading() {
    try {
      const status = await tradingStatusService.getStatus();
      if (status.isOpen === false) {
        // اگر قبلاً بسته شده، دوباره تغییر نده
        return;
      }

      const newStatus = await tradingStatusService.setStatus({
        isOpen: false,
        nextOpenAt: null, // منطق پیش‌فرض سرویس ۹ صبح فردا را تنظیم می‌کند
        reason: "auto_close_no_extension",
      });

      await this.rememberAutoClose(newStatus);

      logger.warn("⚠️ Trading auto-closed due to no healthy extensions", {
        nextOpenAt: newStatus.nextOpenAt,
      });
    } catch (error) {
      logger.error("❌ Failed to auto-close trading", {
        error: error.message,
      });
    }
  }

  /**
   * اگر بازار به خاطر نبود اکستنشن بسته شده بود و مجدد در بازه ۹ تا ۲۱ اکستنشن سلامت شد، بازار را خودکار باز می‌کند
   */
  async maybeAutoReopenTrading() {
    try {
      const status = await tradingStatusService.getStatus();
      if (status.isOpen) {
        return;
      }

      const lastAutoClose = await SystemSetting.get(this.lastAutoCloseKey);
      if (!lastAutoClose?.at || lastAutoClose.reason !== "no_extension") {
        return;
      }

      const statusChangedAt = status.changedAt ? new Date(status.changedAt) : null;
      const autoClosedAt = new Date(lastAutoClose.at);

      // فقط زمانی باز شود که همچنان همان بستن خودکار فعال باشد
      if (
        !statusChangedAt ||
        Math.abs(statusChangedAt.getTime() - autoClosedAt.getTime()) > 1000
      ) {
        return;
      }

      const now = new Date();

      // فقط همان روز و در بازه ۹ تا ۲۱ شب
      if (!this.isSameDay(now, autoClosedAt)) {
        return;
      }

      if (!this.isWithinTradingWindow(now)) {
        logger.info("⏳ Skipping auto-reopen; outside 09:00-21:00 window");
        return;
      }

      const newStatus = await tradingStatusService.setStatus({
        isOpen: true,
        nextOpenAt: null,
        reason: "auto_reopen_after_extension_recovery",
      });

      await this.clearAutoCloseMemory();

      logger.info("✅ Trading auto-reopened after extension recovered", {
        changedAt: newStatus.changedAt,
      });
    } catch (error) {
      logger.error("❌ Failed to auto-reopen trading", {
        error: error.message,
      });
    }
  }

  /**
   * ثبت آخرین بستن خودکار برای تشخیص باز کردن دوباره
   */
  async rememberAutoClose(status) {
    try {
      await SystemSetting.set(
        this.lastAutoCloseKey,
        {
          at: status.changedAt,
          reason: "no_extension",
        },
        "json",
        "آخرین زمان بستن خودکار معاملات به خاطر نبود اکستنشن سالم"
      );
    } catch (error) {
      logger.warn("⚠️ Failed to remember auto-close metadata", {
        error: error.message,
      });
    }
  }

  async clearAutoCloseMemory() {
    try {
      await SystemSetting.set(
        this.lastAutoCloseKey,
        null,
        "json",
        "آخرین زمان بستن خودکار معاملات به خاطر نبود اکستنشن سالم"
      );
    } catch (error) {
      logger.warn("⚠️ Failed to clear auto-close metadata", {
        error: error.message,
      });
    }
  }

  isWithinTradingWindow(date) {
    const start = new Date(date);
    start.setHours(9, 0, 0, 0);
    const end = new Date(date);
    end.setHours(21, 0, 0, 0);
    return date >= start && date <= end;
  }

  isSameDay(a, b) {
    return (
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate()
    );
  }
}

module.exports = new ExtensionMonitorService();
