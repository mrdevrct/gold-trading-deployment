const { DEFAULT_FEES } = require("../../config/constants");
const {
  calculateFinalPrice,
  calculatePriceBreakdown,
} = require("../../utils/helpers");
const logger = require("../../utils/logger");

class PriceCalculatorService {
  /**
   * Calculate final price with all fees and discounts
   */
  calculateFinalPrice(basePrice, user, systemSettings = {}) {
    try {
      const systemFee = systemSettings.system_fee || DEFAULT_FEES.SYSTEM_FEE;
      // userFee is the total fee, should be set from system_fee for new users
      const userFee = user.user_fee !== null && user.user_fee !== undefined 
        ? Number(user.user_fee) 
        : (systemSettings.system_fee || DEFAULT_FEES.SYSTEM_FEE);
      const vipDiscount = user.vip_discount || 0;
      const taxPercent =
        user.tax_percent !== null && user.tax_percent !== undefined
          ? Number(user.tax_percent)
          : systemSettings.tax_percent ?? DEFAULT_FEES.TAX_PERCENT;

      const finalPrice = calculateFinalPrice(
        basePrice,
        systemFee,
        userFee,
        vipDiscount,
        taxPercent
      );

      return {
        basePrice,
        systemFee,
        userFee,
        vipDiscount,
        taxPercent,
        taxAmount: Math.round(basePrice * (taxPercent || 0)),
        finalPrice,
      };
    } catch (error) {
      logger.error("Error calculating final price", {
        basePrice,
        userId: user?.id,
        error: error.message,
      });
      return null;
    }
  }

  /**
   * Calculate detailed price breakdown
   */
  calculateDetailedBreakdown(basePrice, user, systemSettings = {}, amount = 1) {
    try {
      const systemFee = systemSettings.system_fee || DEFAULT_FEES.SYSTEM_FEE;
      // userFee is the total fee, should be set from system_fee for new users
      const userFee = user.user_fee !== null && user.user_fee !== undefined 
        ? Number(user.user_fee) 
        : (systemSettings.system_fee || DEFAULT_FEES.SYSTEM_FEE);
      const vipDiscount = user.vip_discount || 0;
      const taxPercent =
        user.tax_percent !== null && user.tax_percent !== undefined
          ? Number(user.tax_percent)
          : systemSettings.tax_percent ?? DEFAULT_FEES.TAX_PERCENT;

      const breakdown = calculatePriceBreakdown(
        basePrice,
        systemFee,
        userFee,
        vipDiscount,
        taxPercent,
        amount
      );

      return {
        ...breakdown,
        fees: {
          systemFeePercent: (systemFee * 100).toFixed(2) + "%",
          userFeePercent: (userFee * 100).toFixed(2) + "%",
          vipDiscountPercent: (vipDiscount * 100).toFixed(2) + "%",
          taxPercent: ((taxPercent || 0) * 100).toFixed(2) + "%",
        },
      };
    } catch (error) {
      logger.error("Error calculating price breakdown", {
        basePrice,
        amount,
        error: error.message,
      });
      return null;
    }
  }

  /**
   * Calculate price for specific product and amount
   */
  async calculateOrderPrice(productType, amount, user, systemSettings) {
    try {
      const priceCache = require("./priceCache");

      // Get current price
      const priceData = await priceCache.getPrice(productType);

      if (!priceData || priceData.isAvailable === false) {
        throw new Error("Price not available");
      }

      const basePrice = priceData.value;

      // Calculate final price
      const calculation = this.calculateDetailedBreakdown(
        basePrice,
        user,
        systemSettings,
        amount
      );

      return {
        productType,
        amount,
        ...calculation,
        priceSource: priceData.source,
        priceTimestamp: priceData.timestamp,
      };
    } catch (error) {
      logger.error("Error calculating order price", {
        productType,
        amount,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Validate price for order
   */
  validateOrderPrice(orderPrice, currentPrice, maxDifferencePercent = 1) {
    try {
      const difference = Math.abs(orderPrice - currentPrice);
      const differencePercent = (difference / currentPrice) * 100;

      if (differencePercent > maxDifferencePercent) {
        return {
          valid: false,
          reason: "PRICE_CHANGED",
          message: "قیمت تغییر کرده است",
          orderPrice,
          currentPrice,
          differencePercent: differencePercent.toFixed(2),
        };
      }

      return {
        valid: true,
        orderPrice,
        currentPrice,
        differencePercent: differencePercent.toFixed(2),
      };
    } catch (error) {
      logger.error("Error validating order price", {
        orderPrice,
        currentPrice,
        error: error.message,
      });
      return { valid: false, reason: "ERROR", message: error.message };
    }
  }

  /**
   * Calculate profit margin
   */
  calculateProfitMargin(buyPrice, sellPrice) {
    const profit = sellPrice - buyPrice;
    const marginPercent = ((profit / buyPrice) * 100).toFixed(2);

    return {
      buyPrice,
      sellPrice,
      profit,
      marginPercent: parseFloat(marginPercent),
    };
  }

  /**
   * Apply discount to price
   */
  applyDiscount(price, discountPercent) {
    const discount = price * discountPercent;
    const finalPrice = Math.round(price - discount);

    return {
      originalPrice: price,
      discountPercent: (discountPercent * 100).toFixed(2) + "%",
      discountAmount: Math.round(discount),
      finalPrice,
    };
  }

  /**
   * Calculate bulk discount
   */
  calculateBulkDiscount(amount, pricePerUnit) {
    let discountPercent = 0;

    if (amount >= 100) {
      discountPercent = 0.05; // 5%
    } else if (amount >= 50) {
      discountPercent = 0.03; // 3%
    } else if (amount >= 10) {
      discountPercent = 0.01; // 1%
    }

    const subtotal = amount * pricePerUnit;
    const discountAmount = Math.round(subtotal * discountPercent);
    const total = subtotal - discountAmount;

    return {
      amount,
      pricePerUnit,
      subtotal,
      discountPercent: (discountPercent * 100).toFixed(2) + "%",
      discountAmount,
      total,
    };
  }
}

module.exports = new PriceCalculatorService();
