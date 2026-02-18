const { PRODUCT_TYPES, PRICE_SOURCES } = require("../../config/constants");
const { isBuyOperation } = require("../../utils/helpers");
const logger = require("../../utils/logger");

class PriceSelectorService {
  /**
   * Select best price from multiple sources
   * For buy operations: minimum price
   * For sell operations: maximum price
   */
  selectBestPrice(productType, sourcePrices) {
    try {
      if (!sourcePrices || typeof sourcePrices !== "object") {
        logger.warn("Invalid sourcePrices format", { productType, sourcePrices });
        return null;
      }

      // Extract valid prices
      const validPrices = [];

      for (const [source, priceValue] of Object.entries(sourcePrices)) {
        let price = null;

        // Handle different formats:
        // 1. Array format: [34263880] or [{price: 34263880}]
        if (Array.isArray(priceValue)) {
          price = this.extractPrice(priceValue[0]);
        }
        // 2. Direct number format: 34263880
        else if (typeof priceValue === "number") {
          price = priceValue > 0 ? priceValue : null;
        }
        // 3. String format: "34263880"
        else if (typeof priceValue === "string") {
          price = this.extractPrice(priceValue);
        }
        // 4. Object format: {price: 34263880} or {value: 34263880}
        else if (typeof priceValue === "object" && priceValue !== null) {
          price = this.extractPrice(priceValue.price || priceValue.value || priceValue);
        }

        if (price && price > 0) {
          validPrices.push({
            source,
            value: price,
            raw: priceValue,
          });
        }
      }

      if (validPrices.length === 0) {
        logger.warn("No valid prices found", { 
          productType,
          sourcePricesKeys: Object.keys(sourcePrices),
          sourcePricesSample: JSON.stringify(sourcePrices).substring(0, 200),
        });
        return null;
      }

      // Select best price based on operation type
      const isBuy = isBuyOperation(productType);
      const bestPrice = isBuy
        ? this.selectMinPrice(validPrices)
        : this.selectMaxPrice(validPrices);

      logger.logPrice(productType, "Best price selected", {
        source: bestPrice.source,
        value: bestPrice.value,
        isBuyOperation: isBuy,
        totalSources: validPrices.length,
      });

      return bestPrice;
    } catch (error) {
      logger.error("Error selecting best price", {
        productType,
        error: error.message,
      });
      return null;
    }
  }

  /**
   * Select minimum price (for buy operations)
   */
  selectMinPrice(prices) {
    return prices.reduce((min, current) =>
      current.value < min.value ? current : min
    );
  }

  /**
   * Select maximum price (for sell operations)
   */
  selectMaxPrice(prices) {
    return prices.reduce((max, current) =>
      current.value > max.value ? current : max
    );
  }

  /**
   * Extract numeric price from various formats
   */
  extractPrice(priceValue) {
    if (priceValue === null || priceValue === undefined || priceValue === "0") {
      return null;
    }

    if (typeof priceValue === "number") {
      return priceValue;
    }

    if (typeof priceValue === "string") {
      // Remove commas and convert to number
      const cleaned = priceValue.replace(/,/g, "");
      const parsed = parseInt(cleaned, 10);
      return isNaN(parsed) ? null : parsed;
    }

    return null;
  }

  /**
   * استخراج قیمت با اجازه مقدار 0 (برای تشخیص سناریوی همه قیمت‌ها صفر هستند)
   */
  extractPriceAllowZero(priceValue) {
    if (priceValue === null || priceValue === undefined) {
      return null;
    }

    if (Array.isArray(priceValue)) {
      return this.extractPriceAllowZero(priceValue[0]);
    }

    if (typeof priceValue === "object" && priceValue !== null) {
      return this.extractPriceAllowZero(
        priceValue.price || priceValue.value || priceValue
      );
    }

    if (typeof priceValue === "number") {
      return priceValue;
    }

    if (typeof priceValue === "string") {
      const cleaned = priceValue.replace(/,/g, "");
      const parsed = parseInt(cleaned, 10);
      return isNaN(parsed) ? null : parsed;
    }

    return null;
  }

  /**
   * Get all valid prices for a product type
   */
  getAllPrices(productType, sourcePrices) {
    const prices = [];

    for (const [source, priceArray] of Object.entries(sourcePrices)) {
      const price = this.extractPrice(priceArray[0]);

      if (price && price > 0) {
        prices.push({
          source,
          value: price,
          raw: priceArray[0],
        });
      }
    }

    return prices;
  }

  /**
   * Calculate average price from all sources
   */
  calculateAveragePrice(sourcePrices) {
    const validPrices = [];

    for (const [source, priceArray] of Object.entries(sourcePrices)) {
      const price = this.extractPrice(priceArray[0]);
      if (price && price > 0) {
        validPrices.push(price);
      }
    }

    if (validPrices.length === 0) return null;

    const sum = validPrices.reduce((acc, price) => acc + price, 0);
    return Math.round(sum / validPrices.length);
  }

  /**
   * Check price consistency across sources
   * Returns true if prices are within acceptable range
   */
  checkPriceConsistency(sourcePrices, maxDeviationPercent = 5) {
    const validPrices = [];

    for (const [source, priceArray] of Object.entries(sourcePrices)) {
      const price = this.extractPrice(priceArray[0]);
      if (price && price > 0) {
        validPrices.push(price);
      }
    }

    if (validPrices.length < 2) return true;

    const avg = validPrices.reduce((sum, p) => sum + p, 0) / validPrices.length;
    const maxDeviation = avg * (maxDeviationPercent / 100);

    for (const price of validPrices) {
      if (Math.abs(price - avg) > maxDeviation) {
        return false;
      }
    }

    return true;
  }

  /**
   * Get price comparison between sources
   */
  comparePrices(productType, sourcePrices) {
    const prices = this.getAllPrices(productType, sourcePrices);

    if (prices.length === 0) {
      return null;
    }

    const values = prices.map((p) => p.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const avg = Math.round(
      values.reduce((sum, v) => sum + v, 0) / values.length
    );
    const spread = max - min;
    const spreadPercent = ((spread / avg) * 100).toFixed(2);

    return {
      prices,
      statistics: {
        min,
        max,
        avg,
        spread,
        spreadPercent: parseFloat(spreadPercent),
        count: prices.length,
      },
    };
  }

  /**
   * بررسی اینکه آیا همه سورس‌ها مقدار صفر بازگردانده‌اند یا خیر
   */
  areAllSourcesZero(sourcePrices) {
    if (!sourcePrices || typeof sourcePrices !== "object") return false;

    let hasZero = false;

    for (const [, priceValue] of Object.entries(sourcePrices)) {
      const parsed = this.extractPriceAllowZero(priceValue);
      if (parsed === null) continue;
      if (parsed > 0) return false;
      if (parsed === 0) hasZero = true;
    }

    return hasZero;
  }
}

module.exports = new PriceSelectorService();
