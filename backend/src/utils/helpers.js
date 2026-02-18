const crypto = require("crypto");
const { PRODUCT_NAMES, ORDER_STATUS_MESSAGES } = require("../config/constants");

/**
 * Normalize potentially string numeric input to a finite number
 */
const toNumber = (value, defaultValue = 0) => {
  const num = Number(value);
  return Number.isFinite(num) ? num : defaultValue;
};

/**
 * Generate unique order number
 * Format: ORD-{timestamp}-{random}
 */
const generateOrderNumber = () => {
  const timestamp = Date.now();
  const random = Math.floor(Math.random() * 1000)
    .toString()
    .padStart(3, "0");
  return `ORD-${timestamp}-${random}`;
};

/**
 * Format price to Persian currency format
 * Example: 1234567 -> "1,234,567 تومان"
 */
const formatPrice = (price, currency = "تومان") => {
  if (!price || isNaN(price)) return "0 " + currency;

  const formatted = price.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${formatted} ${currency}`;
};

/**
 * Parse price from string format
 * Example: "1,234,567" -> 1234567
 */
const parsePrice = (priceString) => {
  if (typeof priceString === "number") return priceString;
  if (!priceString) return 0;

  return parseInt(priceString.toString().replace(/,/g, ""), 10) || 0;
};

/**
 * Format date to Persian format
 */
const formatDate = (date, includeTime = true) => {
  const d = new Date(date);

  if (isNaN(d.getTime())) return "تاریخ نامعتبر";

  const options = {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    ...(includeTime && {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }),
  };

  return new Intl.DateTimeFormat("fa-IR", options).format(d);
};

/**
 * Get product display name in Persian
 */
const getProductName = (productType) => {
  return PRODUCT_NAMES[productType] || productType;
};

/**
 * Get order status message in Persian
 */
const getOrderStatusMessage = (status) => {
  return ORDER_STATUS_MESSAGES[status] || status;
};

/**
 * Calculate final price with fees and discounts
 * Note: userFee is the total fee (not added to systemFee)
 */
const calculateFinalPrice = (
  basePrice,
  systemFee,
  userFee,
  vipDiscount = 0,
  taxPercent = 0
) => {
  const normalizedBase = toNumber(basePrice, 0);
  const normalizedUserFee = toNumber(userFee, 0);
  const normalizedVipDiscount = toNumber(vipDiscount, 0);
  const normalizedTax = toNumber(taxPercent, 0);

  // userFee is the total fee, not added to systemFee
  const finalFee = Math.max(0, normalizedUserFee - normalizedVipDiscount);
  const feeAmount = normalizedBase * finalFee;
  const taxAmount = normalizedBase * normalizedTax;
  return Math.round(normalizedBase + feeAmount + taxAmount);
};

/**
 * Calculate price breakdown
 * Note: userFee is the total fee (not added to systemFee)
 */
const calculatePriceBreakdown = (
  basePrice,
  systemFee,
  userFee,
  vipDiscount = 0,
  taxPercent = 0,
  amount = 1
) => {
  const normalizedBase = toNumber(basePrice, 0);
  const normalizedUserFee = toNumber(userFee, 0);
  const normalizedVipDiscount = toNumber(vipDiscount, 0);
  const normalizedTax = toNumber(taxPercent, 0);
  const normalizedAmount = toNumber(amount, 1);

  // userFee is the total fee, systemFee is kept for historical tracking only
  const userFeeAmount = Math.round(normalizedBase * normalizedUserFee);
  const vipDiscountAmount = Math.round(normalizedBase * normalizedVipDiscount);
  const taxAmount = Math.round(normalizedBase * normalizedTax);
  const netFees = Math.max(0, userFeeAmount - vipDiscountAmount);
  // Prices are stored in BIGINT (Tomans), so they must stay integer values.
  const finalPricePerUnit = Math.round(normalizedBase + netFees + taxAmount);
  const totalPrice = Math.round(finalPricePerUnit * normalizedAmount);

  // Keep systemFee for historical tracking (calculate it for display)
  const normalizedSystemFee = toNumber(systemFee, 0);
  const systemFeeAmount = Math.round(normalizedBase * normalizedSystemFee);

  return {
    basePrice: normalizedBase,
    systemFee: systemFeeAmount,
    userFee: userFeeAmount,
    vipDiscount: vipDiscountAmount,
    taxAmount,
    totalFees: userFeeAmount, // Total fees is just userFee
    netFees,
    finalPricePerUnit,
    amount: normalizedAmount,
    totalPrice,
  };
};

/**
 * Select best price from multiple sources
 * For buy operations: select minimum price
 * For sell operations: select maximum price
 */
const selectBestPrice = (prices, isBuyOperation = true) => {
  const validPrices = Object.entries(prices)
    .filter(([, value]) => value && value > 0)
    .map(([source, value]) => ({ source, value }));

  if (validPrices.length === 0) return null;

  if (isBuyOperation) {
    // For buying, select minimum price
    return validPrices.reduce((min, current) =>
      current.value < min.value ? current : min
    );
  } else {
    // For selling, select maximum price
    return validPrices.reduce((max, current) =>
      current.value > max.value ? current : max
    );
  }
};

/**
 * Check if product type is buy operation
 */
const isBuyOperation = (productType) => {
  return productType.toLowerCase().startsWith("buy");
};

/**
 * Check if product type is sell operation
 */
const isSellOperation = (productType) => {
  return productType.toLowerCase().startsWith("sell");
};

/**
 * Generate random string
 */
const generateRandomString = (length = 32) => {
  return crypto.randomBytes(length).toString("hex");
};

/**
 * Hash password with salt
 */
const hashPassword = async (password) => {
  const bcrypt = require("bcryptjs");
  const saltRounds = 12;
  return await bcrypt.hash(password, saltRounds);
};

/**
 * Compare password with hash
 */
const comparePassword = async (password, hash) => {
  const bcrypt = require("bcryptjs");
  return await bcrypt.compare(password, hash);
};

/**
 * Sleep/delay function
 */
const sleep = (ms) => {
  return new Promise((resolve) => setTimeout(resolve, ms));
};

/**
 * Retry function with exponential backoff
 */
const retryWithBackoff = async (fn, maxRetries = 3, baseDelay = 1000) => {
  let lastError;

  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (i < maxRetries - 1) {
        const delay = baseDelay * Math.pow(2, i);
        await sleep(delay);
      }
    }
  }

  throw lastError;
};

/**
 * Paginate array
 */
const paginate = (array, page = 1, limit = 20) => {
  const offset = (page - 1) * limit;
  const paginatedItems = array.slice(offset, offset + limit);

  return {
    data: paginatedItems,
    pagination: {
      page,
      limit,
      total: array.length,
      totalPages: Math.ceil(array.length / limit),
      hasNext: offset + limit < array.length,
      hasPrev: page > 1,
    },
  };
};

/**
 * Create pagination metadata
 */
const createPaginationMeta = (page, limit, total) => {
  const totalPages = Math.ceil(total / limit);

  return {
    page,
    limit,
    total,
    totalPages,
    hasNext: page < totalPages,
    hasPrev: page > 1,
  };
};

/**
 * Validate price freshness
 */
const isPriceFresh = (priceTimestamp, maxAgeSeconds = 15) => {
  const now = Date.now();
  const priceTime = new Date(priceTimestamp).getTime();
  const ageInSeconds = (now - priceTime) / 1000;

  return ageInSeconds <= maxAgeSeconds;
};

/**
 * Calculate VIP tier based on stats
 */
const calculateVIPTier = (totalVolume, totalTransactions, vipRequirements) => {
  const tiers = Object.entries(vipRequirements).reverse(); // Start from highest tier

  for (const [tier, requirements] of tiers) {
    if (
      totalVolume >= requirements.min_volume &&
      totalTransactions >= requirements.min_transactions
    ) {
      return {
        tier,
        discount: requirements.discount,
        requirements,
      };
    }
  }

  return null; // Not eligible for VIP
};

/**
 * Format phone number
 */
const formatPhoneNumber = (phone) => {
  if (!phone) return "";

  const cleaned = phone.replace(/\D/g, "");

  if (cleaned.length === 11 && cleaned.startsWith("09")) {
    return `${cleaned.slice(0, 4)}-${cleaned.slice(4, 7)}-${cleaned.slice(7)}`;
  }

  return phone;
};

/**
 * Mask sensitive data
 */
const maskData = (data, visibleChars = 4) => {
  if (!data || typeof data !== "string") return "";

  if (data.length <= visibleChars) return data;

  const visible = data.slice(-visibleChars);
  const masked = "*".repeat(data.length - visibleChars);

  return masked + visible;
};

/**
 * Sanitize object (remove null/undefined values)
 */
const sanitizeObject = (obj) => {
  return Object.entries(obj).reduce((acc, [key, value]) => {
    if (value !== null && value !== undefined) {
      acc[key] = value;
    }
    return acc;
  }, {});
};

/**
 * Deep clone object
 */
const deepClone = (obj) => {
  return JSON.parse(JSON.stringify(obj));
};

/**
 * Check if object is empty
 */
const isEmpty = (obj) => {
  if (!obj) return true;
  if (Array.isArray(obj)) return obj.length === 0;
  if (typeof obj === "object") return Object.keys(obj).length === 0;
  return false;
};

/**
 * Generate API response
 */
const createResponse = (
  success,
  data = null,
  message = null,
  errors = null
) => {
  const response = { success };

  if (message) response.message = message;
  if (data) response.data = data;
  if (errors) response.errors = errors;

  return response;
};

/**
 * Create success response
 */
const successResponse = (data = null, message = "عملیات موفق") => {
  return createResponse(true, data, message);
};

/**
 * Create error response
 */
const errorResponse = (message = "خطا در انجام عملیات", errors = null) => {
  return createResponse(false, null, message, errors);
};

/**
 * Extract numeric value from string
 */
const extractNumber = (str) => {
  if (typeof str === "number") return str;
  if (!str) return 0;

  const match = str.toString().match(/\d+/g);
  return match ? parseInt(match.join(""), 10) : 0;
};

/**
 * Convert Persian/Arabic digits to English
 */
const convertDigitsToEnglish = (str) => {
  if (!str) return str;

  const persianDigits = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];
  const arabicDigits = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

  let result = str.toString();

  for (let i = 0; i < 10; i++) {
    result = result.replace(new RegExp(persianDigits[i], "g"), i.toString());
    result = result.replace(new RegExp(arabicDigits[i], "g"), i.toString());
  }

  return result;
};

/**
 * Truncate string
 */
const truncate = (str, maxLength = 50, suffix = "...") => {
  if (!str || str.length <= maxLength) return str;
  return str.slice(0, maxLength - suffix.length) + suffix;
};

/**
 * Get time difference in human-readable format
 */
const getTimeDifference = (date) => {
  const now = new Date();
  const past = new Date(date);
  const diffMs = now - past;

  const seconds = Math.floor(diffMs / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 0) return `${days} روز پیش`;
  if (hours > 0) return `${hours} ساعت پیش`;
  if (minutes > 0) return `${minutes} دقیقه پیش`;
  if (seconds > 0) return `${seconds} ثانیه پیش`;
  return "همین الان";
};

/**
 * Generate order tracking URL
 */
const generateOrderTrackingUrl = (orderNumber, baseUrl = "") => {
  return `${baseUrl}/track/${orderNumber}`;
};

/**
 * Validate JSON string
 */
const isValidJSON = (str) => {
  try {
    JSON.parse(str);
    return true;
  } catch {
    return false;
  }
};

/**
 * Safe JSON parse
 */
const safeJSONParse = (str, defaultValue = null) => {
  try {
    return JSON.parse(str);
  } catch {
    return defaultValue;
  }
};

module.exports = {
  generateOrderNumber,
  formatPrice,
  parsePrice,
  formatDate,
  getProductName,
  getOrderStatusMessage,
  calculateFinalPrice,
  calculatePriceBreakdown,
  selectBestPrice,
  isBuyOperation,
  isSellOperation,
  generateRandomString,
  hashPassword,
  comparePassword,
  sleep,
  retryWithBackoff,
  paginate,
  createPaginationMeta,
  isPriceFresh,
  calculateVIPTier,
  formatPhoneNumber,
  maskData,
  sanitizeObject,
  deepClone,
  isEmpty,
  createResponse,
  successResponse,
  errorResponse,
  extractNumber,
  convertDigitsToEnglish,
  truncate,
  getTimeDifference,
  generateOrderTrackingUrl,
  isValidJSON,
  safeJSONParse,
};
