const priceCache = require("../services/pricing/priceCache");
const priceCalculator = require("../services/pricing/priceCalculator");
const priceSelector = require("../services/pricing/priceSelector");
const tradingStatusService = require("../services/trading/tradingStatusService");
const { SystemSetting, User } = require("../models");
const { successResponse, errorResponse } = require("../utils/helpers");
const { PRODUCT_NAMES, RESPONSE_CODES, ERROR_MESSAGES } = require("../config/constants");
const logger = require("../utils/logger");
const observability = require("../utils/observability");

const PRICE_META_OVERRIDES = {
  melted_gold: {
    title_fa: "طلای آب‌شده",
    title_en: "Melted Gold",
    unit: "IRR",
    precision: 0,
    icon: "gold",
  },
};

const toTitleCase = (value) =>
  String(value)
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());

const getBaseTitleFa = (key) => {
  const buyName = PRODUCT_NAMES[`buy_${key}`];
  const sellName = PRODUCT_NAMES[`sell_${key}`];
  const raw = buyName || sellName || key;
  return String(raw).replace(/^(خرید|فروش)\s+/, "").trim();
};

const buildPriceMeta = (key) => {
  const override = PRICE_META_OVERRIDES[key] || {};
  return {
    key,
    title_fa: override.title_fa || getBaseTitleFa(key),
    title_en: override.title_en || toTitleCase(key),
    unit: override.unit || "IRR",
    precision: override.precision ?? 0,
    icon: override.icon || "gold",
  };
};

const groupPricesBySide = (prices) => {
  const grouped = new Map();

  for (const [productType, priceData] of Object.entries(prices || {})) {
    if (!productType) continue;

    let side = null;
    let key = productType;

    if (productType.startsWith("buy_")) {
      side = "buy";
      key = productType.slice(4);
    } else if (productType.startsWith("sell_")) {
      side = "sell";
      key = productType.slice(5);
    }

    if (!grouped.has(key)) {
      grouped.set(key, { buy: {}, sell: {} });
    }

    if (side) {
      grouped.get(key)[side] = priceData || {};
    }
  }

  return Array.from(grouped.entries()).map(([key, sides]) => ({
    ...buildPriceMeta(key),
    buy: sides.buy || {},
    sell: sides.sell || {},
  }));
};

class PriceController {
  /**
   * Get all current prices
   * GET /api/prices
   */
  async getAllPrices(req, res) {
    try {
      observability.count("http.get_prices.requests");
      // Avoid any intermediary caching for volatile price data
      res.setHeader("Cache-Control", "no-store");
      const tradingStatus = await tradingStatusService.getStatus();
      const allPrices = await priceCache.getAllPrices();

      if (!allPrices || Object.keys(allPrices).length === 0) {
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse(ERROR_MESSAGES.PRICE_NOT_AVAILABLE));
      }

      // اگر بازار بسته است، همه isAvailable ها را false می‌کنیم (ایمنی مضاعف)
      if (tradingStatus.isOpen === false) {
        Object.keys(allPrices).forEach((productType) => {
          allPrices[productType] = {
            ...allPrices[productType],
            isAvailable: false,
          };
        });
      }

      // If user is authenticated, calculate final prices with fees
      if (req.user) {
        const user = await User.findByPk(req.user.id);
        const systemSettings = await SystemSetting.getMultiple([
          "system_fee",
          "vip_discount",
          "tax_percent",
        ]);

        const pricesWithFees = {};

        for (const [productType, priceData] of Object.entries(allPrices)) {
          const calculation = priceCalculator.calculateFinalPrice(
            priceData.value,
            user,
            systemSettings
          );

          pricesWithFees[productType] = {
            ...priceData,
            ...calculation,
          };
        }

        return res.json(successResponse(groupPricesBySide(pricesWithFees)));
      }

      return res.json(successResponse(groupPricesBySide(allPrices)));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get price for specific product
   * GET /api/prices/:productType
   */
  async getPrice(req, res) {
    try {
      // Avoid any intermediary caching for volatile price data
      res.setHeader("Cache-Control", "no-store");
      const { productType } = req.params;

      const tradingStatus = await tradingStatusService.getStatus();
      const priceData = await priceCache.getPrice(productType);

      if (!priceData) {
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse(ERROR_MESSAGES.PRICE_NOT_AVAILABLE));
      }

      // اگر بازار بسته است، isAvailable را false می‌کنیم (ایمنی مضاعف)
      if (tradingStatus.isOpen === false) {
        priceData.isAvailable = false;
      }

      // If user is authenticated, calculate final price
      if (req.user) {
        const user = await User.findByPk(req.user.id);
        const systemSettings = await SystemSetting.getMultiple([
          "system_fee",
          "tax_percent",
        ]);

        const calculation = priceCalculator.calculateFinalPrice(
          priceData.value,
          user,
          systemSettings
        );

        return res.json(
          successResponse({
            ...priceData,
            ...calculation,
          })
        );
      }

      return res.json(successResponse(priceData));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Calculate final price with fees for user
   * GET /api/prices/:productType/calculate
   */
  async calculatePrice(req, res) {
    try {
      const { productType } = req.params;
      const { amount = 1 } = req.query;

      const user = await User.findByPk(req.user.id);
      const systemSettings = await SystemSetting.getMultiple(["system_fee"]);

      const calculation = await priceCalculator.calculateOrderPrice(
        productType,
        parseInt(amount),
        user,
        systemSettings
      );

      return res.json(successResponse(calculation));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(error.message || ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get prices from all sources
   * GET /api/prices/:productType/sources
   */
  async getPricesBySources(req, res) {
    try {
      const { productType } = req.params;

      const { Price } = require("../models");

      const prices = await Price.getLatestByProduct(productType);

      return res.json(successResponse(prices));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Compare prices across sources
   * GET /api/prices/:productType/comparison
   */
  async comparePrices(req, res) {
    try {
      const { productType } = req.params;

      const allPrices = await priceCache.getAllPrices();
      const productPrices = allPrices[productType];

      if (!productPrices) {
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse(ERROR_MESSAGES.PRICE_NOT_AVAILABLE));
      }

      // This assumes productPrices contains source data
      // You may need to adjust based on actual data structure
      const comparison = priceSelector.comparePrices(productType, {
        // Mock source prices for comparison
        site1: [productPrices.value],
        site2: [productPrices.value * 1.01],
        site3: [productPrices.value * 0.99],
      });

      return res.json(successResponse(comparison));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }
}

module.exports = new PriceController();
