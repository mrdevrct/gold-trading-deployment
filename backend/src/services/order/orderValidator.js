const {
  ORDER_STATUS,
  PURCHASE_LIMITS,
  ERROR_MESSAGES
} = require("../../config/constants");
const { isPriceFresh } = require("../../utils/helpers");
const priceCache = require("../pricing/priceCache");
const priceCalculator = require("../pricing/priceCalculator");
const tradingStatusService = require("../trading/tradingStatusService");
const logger = require("../../utils/logger");
const COIN_PRODUCT_SUFFIXES = new Set([
  "full",
  "half",
  "quarter",
  "oldfull",
  "oldhalf",
  "oldquarter",
]);

const isCoinProductType = (productType) => {
  if (typeof productType !== "string") return false;
  const suffix = productType.replace(/^(buy_|sell_)/, "");
  return COIN_PRODUCT_SUFFIXES.has(suffix);
};

class OrderValidatorService {
  /**
   * Validate order creation
   */
  async validateOrderCreation(orderData, user) {
    const errors = [];

    try {
      // وضعیت سراسری بازار
      const tradingStatus = await tradingStatusService.getStatus();
      if (!tradingStatus.isOpen) {
        errors.push({
          field: "general",
          message: "در حال حاضر معاملات به صورت موقت بسته است",
        });
        return {
          valid: false,
          errors,
        };
      }

      // Validate amount
      const normalizedAmount = Number(orderData.amount);
      if (!Number.isFinite(normalizedAmount)) {
        errors.push({ field: "amount", message: "تعداد باید عدد معتبر باشد" });
      }

      if (normalizedAmount > 1000) {
        errors.push({
          field: "amount",
          message: "تعداد نمی‌تواند بیشتر از 1000 باشد",
        });
      }

      if (
        isCoinProductType(orderData.product_type) &&
        !Number.isInteger(normalizedAmount)
      ) {
        errors.push({
          field: "amount",
          message: "برای سکه مقدار باید عدد صحیح باشد",
        });
      }

      if (isCoinProductType(orderData.product_type) && normalizedAmount < 1) {
        errors.push({
          field: "amount",
          message: "برای سکه حداقل مقدار 1 است",
        });
      }

      if (!isCoinProductType(orderData.product_type) && normalizedAmount <= 0) {
        errors.push({
          field: "amount",
          message: "برای طلا مقدار باید بیشتر از صفر باشد",
        });
      }

      // Validate product type
      if (!orderData.product_type) {
        errors.push({ field: "product_type", message: "نوع محصول الزامی است" });
      }

      // Check price availability
      const currentPrice = await priceCache.getPrice(orderData.product_type);

      if (!currentPrice) {
        errors.push({
          field: "product_type",
          message: ERROR_MESSAGES.PRICE_NOT_AVAILABLE,
        });
      } else if (currentPrice.isAvailable === false) {
        errors.push({
          field: "product_type",
          message: "ترید این محصول موقتاً غیرفعال است",
        });
      }

      // Validate price snapshot freshness
      if (orderData.price_snapshot && currentPrice) {
        const priceValidation = priceCalculator.validateOrderPrice(
          orderData.price_snapshot,
          currentPrice.value
        );

        if (!priceValidation.valid) {
          errors.push({
            field: "price_snapshot",
            message: priceValidation.message,
            details: priceValidation,
          });
        }
      }

      // Check purchase limits
      const limitCheck = await this.checkPurchaseLimits(user, orderData);
      if (!limitCheck.valid) {
        errors.push({
          field: "amount",
          message: limitCheck.message,
        });
      }

      // Check user balance (if applicable)
      const balanceCheck = await this.checkUserBalance(user, orderData);
      if (!balanceCheck.valid) {
        errors.push({
          field: "total_price",
          message: balanceCheck.message,
        });
      }

      return {
        valid: errors.length === 0,
        errors,
      };
    } catch (error) {
      logger.error("Error validating order creation", {
        userId: user.id,
        error: error.message,
      });

      return {
        valid: false,
        errors: [{ field: "general", message: "خطا در اعتبارسنجی سفارش" }],
      };
    }
  }

  /**
   * Check purchase limits
   */
  async checkPurchaseLimits(user, orderData) {
    try {
      // Super admins are exempt from purchase limits
      if (typeof user.isSuperAdmin === "function" && user.isSuperAdmin()) {
        return { valid: true };
      }

      const orderProcessor = require("./orderProcessor");

      // Get user's order stats
      const stats = await orderProcessor.getUserOrderStats(user.id);

      // Get user limits
      const { SystemSetting } = require("../../models");
      const limitsSettings = await SystemSetting.getMultiple([
        "default_daily_limit",
        "default_transaction_limit",
      ]);

      const dailyLimit =
        user.daily_limit ??
        limitsSettings.default_daily_limit ??
        PURCHASE_LIMITS.DEFAULT_DAILY_LIMIT;
      const transactionLimit =
        user.transaction_limit ??
        limitsSettings.default_transaction_limit ??
        PURCHASE_LIMITS.DEFAULT_TRANSACTION_LIMIT;

      // Check transaction limit
      if (orderData.total_price > transactionLimit) {
        return {
          valid: false,
          message: `مبلغ سفارش از محدودیت تراکنش (${transactionLimit.toLocaleString(
            "fa-IR"
          )} تومان) تجاوز می‌کند`,
        };
      }

      // Check daily limit (simplified - should check today's orders only)
      const todayVolume = stats.total_volume; // In production, calculate today's volume

      if (todayVolume + orderData.total_price > dailyLimit) {
        return {
          valid: false,
          message: `مبلغ سفارش از محدودیت روزانه شما تجاوز می‌کند`,
        };
      }

      return { valid: true };
    } catch (error) {
      logger.error("Error checking purchase limits", {
        userId: user.id,
        error: error.message,
      });
      return { valid: false, message: "خطا در بررسی محدودیت‌ها" };
    }
  }

  /**
   * Check user balance (placeholder - implement based on payment system)
   */
  async checkUserBalance(user, orderData) {
    try {
      // This is a placeholder
      // In production, check if user has sufficient balance/credit

      return { valid: true };
    } catch (error) {
      logger.error("Error checking user balance", {
        userId: user.id,
        error: error.message,
      });
      return { valid: false, message: ERROR_MESSAGES.INSUFFICIENT_BALANCE };
    }
  }

  /**
   * Validate order update
   */
  validateOrderUpdate(order, updateData) {
    const errors = [];

    // Validate status transition
    if (updateData.status) {
      const validTransition = this.isValidStatusTransition(
        order.status,
        updateData.status
      );

      if (!validTransition) {
        errors.push({
          field: "status",
          message: `تغییر وضعیت از ${order.status} به ${updateData.status} مجاز نیست`,
        });
      }
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }

  /**
   * Check if status transition is valid
   */
  isValidStatusTransition(currentStatus, newStatus) {
    const validTransitions = {
      [ORDER_STATUS.PENDING]: [
        ORDER_STATUS.PROCESSING,
        ORDER_STATUS.CANCELLED,
        ORDER_STATUS.EXPIRED,
      ],
      [ORDER_STATUS.PROCESSING]: [ORDER_STATUS.COMPLETED, ORDER_STATUS.FAILED],
      [ORDER_STATUS.COMPLETED]: [],
      [ORDER_STATUS.FAILED]: [],
      [ORDER_STATUS.CANCELLED]: [],
      [ORDER_STATUS.EXPIRED]: [],
    };

    return validTransitions[currentStatus]?.includes(newStatus) || false;
  }

  /**
   * Validate order cancellation
   */
  validateOrderCancellation(order, user) {
    const errors = [];

    // Check if order belongs to user
    if (order.user_id !== user.id) {
      errors.push({
        field: "order",
        message: "شما مجاز به لغو این سفارش نیستید",
      });
    }

    // Check if order can be cancelled
    if (order.status !== ORDER_STATUS.PENDING) {
      errors.push({
        field: "status",
        message: "فقط سفارشات در حالت انتظار قابل لغو هستند",
      });
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }
}

module.exports = new OrderValidatorService();
