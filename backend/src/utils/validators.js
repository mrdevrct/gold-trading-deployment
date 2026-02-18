const { body, param, query, validationResult } = require("express-validator");
const { PRODUCT_TYPES, USER_ROLES } = require("../config/constants");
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

/**
 * Validation helper - returns validation errors
 */
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: "خطای اعتبارسنجی",
      errors: errors.array().map((err) => ({
        field: err.param,
        message: err.msg,
      })),
    });
  }
  next();
};

/**
 * User Registration Validation
 */
const validateRegister = [
  body("username")
    .trim()
    .isLength({ min: 3, max: 50 })
    .withMessage("نام کاربری باید بین 3 تا 50 کاراکتر باشد")
    .matches(/^[a-zA-Z0-9_]+$/)
    .withMessage("نام کاربری فقط می‌تواند شامل حروف، اعداد و _ باشد"),

  body("password")
    .isLength({ min: 8, max: 128 })
    .withMessage("رمز عبور باید بین 8 تا 128 کاراکتر باشد")
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/)
    .withMessage("رمز عبور باید شامل حروف کوچک، بزرگ و عدد باشد"),

  body("full_name")
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage("نام کامل باید بین 2 تا 100 کاراکتر باشد"),

  body("phone")
    .matches(/^09\d{9}$/)
    .withMessage("شماره موبایل معتبر نیست (مثال: 09123456789)"),

  validate,
];

/**
 * User Login Validation
 */
const validateLogin = [
  body("username").trim().notEmpty().withMessage("نام کاربری الزامی است"),

  body("password").notEmpty().withMessage("رمز عبور الزامی است"),

  validate,
];

/**
 * Phone Login Validation
 */
const validateLoginWithPhone = [
  body("phone")
    .matches(/^09\d{9}$/)
    .withMessage("شماره موبایل معتبر نیست (مثال: 09123456789)"),
  validate,
];

/**
 * Order Creation Validation
 */
const validateCreateOrder = [
  body("product_type")
    .isIn(Object.values(PRODUCT_TYPES))
    .withMessage("نوع محصول نامعتبر است"),

  body("amount")
    .custom((value, { req }) => {
      const amount = Number(value);
      if (!Number.isFinite(amount)) {
        throw new Error("تعداد باید عدد باشد");
      }
      const productType = req.body?.product_type;
      if (isCoinProductType(productType)) {
        if (!Number.isInteger(amount)) {
          throw new Error("برای سکه مقدار باید عدد صحیح باشد");
        }
        if (amount < 1 || amount > 1000) {
          throw new Error("تعداد سکه باید بین 1 تا 1000 باشد");
        }
      } else if (amount <= 0 || amount > 1000) {
        throw new Error("مقدار طلا باید بیشتر از صفر و حداکثر 1000 باشد");
      }
      return true;
    })
    .toFloat(),

  body("price_snapshot")
    .isFloat({ min: 0 })
    .withMessage("قیمت باید عدد مثبت باشد"),

  body("payment_reference")
    .isString()
    .isLength({ min: 6, max: 64 })
    .withMessage("مرجع پرداخت نامعتبر است"),

  body("website")
    .optional()
    .trim()
    .isLength({ min: 3, max: 100 })
    .withMessage("نام وبسایت نامعتبر است"),

  validate,
];

/**
 * Price Update Validation (Extension)
 */
const validatePriceUpdate = [
  body("type")
    .equals("price_update")
    .withMessage("نوع پیام باید price_update باشد"),

  body("site").isString().withMessage("سایت باید رشته باشد"),

  body("timestamp").isISO8601().withMessage("تایم استمپ نامعتبر است"),

  body("prices").isObject().withMessage("قیمت‌ها باید آبجکت باشد"),

  validate,
];

/**
 * Order Status Update Validation (Extension)
 */
const validateOrderStatusUpdate = [
  body("type")
    .equals("order_status_update")
    .withMessage("نوع پیام باید order_status_update باشد"),

  body("order_id").isString().notEmpty().withMessage("شناسه سفارش الزامی است"),

  body("status")
    .isIn(["pending", "processing", "completed", "failed"])
    .withMessage("وضعیت نامعتبر است"),

  body("message").optional().isString().withMessage("پیام باید رشته باشد"),

  validate,
];

/**
 * Admin - Update User Fee Validation
 */
const validateUpdateUserFee = [
  param("userId").isInt().withMessage("شناسه کاربر نامعتبر است"),

  body("user_fee")
    .isFloat({ min: 0, max: 1 })
    .withMessage("کارمزد کاربر باید بین 0 تا 1 باشد"),

  validate,
];

/**
 * Admin - Update System Settings Validation
 */
const validateUpdateSystemSettings = [
  body("system_fee")
    .optional()
    .isFloat({ min: 0, max: 1 })
    .withMessage("کارمزد سیستم باید بین 0 تا 1 باشد"),

  body("vip_discount")
    .optional()
    .isFloat({ min: 0, max: 1 })
    .withMessage("تخفیف VIP باید بین 0 تا 1 باشد"),

  body("AUTO_CLOSE_ON_NO_EXTENSION")
    .optional()
    .isBoolean()
    .withMessage("AUTO_CLOSE_ON_NO_EXTENSION باید boolean باشد")
    .toBoolean(),

  body("NO_EXTENSION_ALERT_COOLDOWN_MINUTES")
    .optional()
    .isInt({ min: 1, max: 1440 })
    .withMessage("NO_EXTENSION_ALERT_COOLDOWN_MINUTES باید بین 1 تا 1440 دقیقه باشد"),

  validate,
];

/**
 * Admin - Update Purchase Limits Validation
 */
const validateUpdatePurchaseLimits = [
  param("userId").isInt().withMessage("شناسه کاربر نامعتبر است"),

  body("daily_limit")
    .optional()
    .isFloat({ min: 0 })
    .withMessage("محدودیت روزانه باید عدد مثبت باشد"),

  body("transaction_limit")
    .optional()
    .isFloat({ min: 0 })
    .withMessage("محدودیت تراکنش باید عدد مثبت باشد"),

  validate,
];

/**
 * Pagination Validation
 */
const validatePagination = [
  query("page")
    .optional()
    .isInt({ min: 1 })
    .withMessage("شماره صفحه باید عدد مثبت باشد"),

  query("limit")
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage("محدودیت باید بین 1 تا 100 باشد"),

  validate,
];

/**
 * Admin Pagination Validation (higher limits allowed for admin views)
 */
const validateAdminPagination = [
  query("page")
    .optional()
    .isInt({ min: 1 })
    .withMessage("شماره صفحه باید عدد مثبت باشد"),

  query("limit")
    .optional()
    .isInt({ min: 1, max: 1000 })
    .withMessage("محدودیت باید بین 1 تا 1000 باشد"),

  validate,
];

/**
 * Price history filters validation (admin)
 */
const validatePriceHistoryFilters = [
  query("productType")
    .notEmpty()
    .withMessage("نوع محصول الزامی است")
    .isIn(Object.values(PRODUCT_TYPES))
    .withMessage("نوع محصول نامعتبر است"),

  query("hours")
    .optional()
    .isInt({ min: 1, max: 720 })
    .withMessage("بازه زمانی باید بین 1 تا 720 ساعت باشد"),

  query("chartLimit")
    .optional()
    .isInt({ min: 1, max: 1000 })
    .withMessage("chartLimit باید بین 1 تا 1000 باشد"),

  query("includeChart")
    .optional()
    .isBoolean()
    .withMessage("includeChart باید مقدار بولین باشد"),

  validate,
];

/**
 * Order ID Validation
 */
const validateOrderId = [
  param("orderId").isString().notEmpty().withMessage("شناسه سفارش الزامی است"),

  validate,
];

/**
 * Product Type Validation
 */
const validateProductType = [
  param("productType")
    .isIn(Object.values(PRODUCT_TYPES))
    .withMessage("نوع محصول نامعتبر است"),

  validate,
];

/**
 * Admin - Update trading flag for product
 */
const validateTradingFlagUpdate = [
  param("productType")
    .isIn(Object.values(PRODUCT_TYPES))
    .withMessage("نوع محصول نامعتبر است"),

  body("is_enabled")
    .isBoolean()
    .withMessage("وضعیت باید boolean باشد")
    .toBoolean(),

  body("reason")
    .optional()
    .isString()
    .isLength({ max: 255 })
    .withMessage("توضیح باید حداکثر 255 کاراکتر باشد"),

  validate,
];

/**
 * Statement Query Validation
 */
const validateStatementQuery = [
  query("range")
    .optional()
    .isIn(["3d", "7d", "30d", "90d"])
    .withMessage("بازه زمانی نامعتبر است"),

  query("from")
    .optional()
    .isISO8601()
    .withMessage("تاریخ from نامعتبر است"),

  query("to")
    .optional()
    .isISO8601()
    .withMessage("تاریخ to نامعتبر است"),

  query("page")
    .optional()
    .isInt({ min: 1 })
    .withMessage("page باید عدد مثبت باشد"),

  query("pageSize")
    .optional()
    .isInt({ min: 1, max: 200 })
    .withMessage("pageSize باید بین 1 تا 200 باشد"),

  validate,
];

/**
 * Statement Query Validation (admin with userId)
 */
const validateStatementAdmin = [
  param("userId").isInt().withMessage("شناسه کاربر نامعتبر است"),
  ...validateStatementQuery.filter((v) => v !== validate),
  validate,
];

/**
 * Admin - Update trading status (global)
 */
const validateTradingStatusUpdate = [
  body("isOpen").isBoolean().withMessage("isOpen باید boolean باشد").toBoolean(),
  body("nextOpenAt")
    .optional({ nullable: true })
    .isISO8601()
    .withMessage("nextOpenAt باید تاریخ/زمان معتبر باشد"),
  validate,
];

/**
 * Extension Handshake Validation
 */
const validateExtensionHandshake = [
  body("extId").isString().notEmpty().withMessage("شناسه اکستنشن الزامی است"),

  body("nonce").isUUID().withMessage("نانس باید UUID باشد"),

  body("timestamp").isInt().withMessage("تایم استمپ باید عدد باشد"),

  body("signature").isString().notEmpty().withMessage("امضا الزامی است"),

  validate,
];

/**
 * User Role Validation
 */
const validateUserRole = [
  body("role")
    .isIn(Object.values(USER_ROLES))
    .withMessage("نقش کاربری نامعتبر است"),

  validate,
];

/**
 * OTP Verification Validation
 */
const validateVerifyOTP = [
  body("phone")
    .matches(/^09\d{9}$/)
    .withMessage("شماره موبایل معتبر نیست"),

  body("code")
    .isLength({ min: 4, max: 6 })
    .withMessage("کد تأیید نامعتبر است")
    .matches(/^\d+$/)
    .withMessage("کد تأیید باید عددی باشد"),

  body("purpose")
    .optional()
    .isIn(["register", "login"])
    .withMessage("نوع درخواست نامعتبر است"),

  validate,
];

/**
 * Date Range Validation
 */
const validateDateRange = [
  query("start_date")
    .optional()
    .isISO8601()
    .withMessage("تاریخ شروع نامعتبر است"),

  query("end_date")
    .optional()
    .isISO8601()
    .withMessage("تاریخ پایان نامعتبر است"),

  validate,
];

/**
 * Custom validator - Check if value is numeric string
 */
const isNumericString = (value) => {
  return /^\d+$/.test(value);
};

/**
 * Custom validator - Check if Persian text
 */
const isPersianText = (value) => {
  return /^[\u0600-\u06FF\s]+$/.test(value);
};

/**
 * Sanitize input - Remove dangerous characters
 */
const sanitizeInput = (input) => {
  if (typeof input !== "string") return input;

  return input
    .replace(/<script[^>]*>.*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, "")
    .trim();
};

/**
 * Validate Iranian National Code
 */
const validateNationalCode = (code) => {
  if (!/^\d{10}$/.test(code)) return false;

  const check = parseInt(code[9]);
  let sum = 0;

  for (let i = 0; i < 9; i++) {
    sum += parseInt(code[i]) * (10 - i);
  }

  const remainder = sum % 11;

  return (
    (remainder < 2 && check === remainder) ||
    (remainder >= 2 && check === 11 - remainder)
  );
};

/**
 * Validate Iranian Phone Number
 */
const validateIranianPhone = (phone) => {
  return /^09\d{9}$/.test(phone);
};

/**
 * Validate Order Number Format
 */
const validateOrderNumber = (orderNumber) => {
  return /^ORD-\d{13}-\d{3}$/.test(orderNumber);
};

/**
 * Validate Price Value
 */
const validatePriceValue = (price) => {
  return typeof price === "number" && price > 0 && price < 1000000000000; // Max 1 trillion
};

/**
 * Validate Amount Value
 */
const validateAmountValue = (amount) => {
  const normalizedAmount = Number(amount);
  return (
    Number.isFinite(normalizedAmount) &&
    normalizedAmount > 0 &&
    normalizedAmount <= 1000
  );
};

module.exports = {
  validate,
  validateRegister,
  validateLogin,
  validateLoginWithPhone,
  validateCreateOrder,
  validatePriceUpdate,
  validateOrderStatusUpdate,
  validateUpdateUserFee,
  validateUpdateSystemSettings,
  validateUpdatePurchaseLimits,
  validatePagination,
  validateAdminPagination,
  validatePriceHistoryFilters,
  validateOrderId,
  validateProductType,
  validateExtensionHandshake,
  validateUserRole,
  validateDateRange,
  validateVerifyOTP,
  isNumericString,
  isPersianText,
  sanitizeInput,
  validateNationalCode,
  validateIranianPhone,
  validateOrderNumber,
  validatePriceValue,
  validateAmountValue,
  validateTradingFlagUpdate,
  validateStatementQuery,
  validateStatementAdmin,
  validateTradingStatusUpdate,
};
