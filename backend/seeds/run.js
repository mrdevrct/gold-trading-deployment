const path = require("path");

require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const {
  sequelize,
  User,
  Order,
  Price,
  Extension,
  VIPConfig,
  SystemSetting,
  TradingFlag,
  Notification,
  OTPCode,
} = require("../src/models");
const {
  PRODUCT_TYPES,
  PRICE_SOURCES,
  ORDER_STATUS,
  PAYMENT_STATUS,
  VIP_TIERS,
  VIP_REQUIREMENTS,
  USER_ROLES,
  ORDER_STATUS_MESSAGES,
} = require("../src/config/constants");

const argv = process.argv.slice(2);
const hasFlag = (flag) => argv.includes(flag);
const getArg = (name, fallback) => {
  const idx = argv.indexOf(`--${name}`);
  if (idx === -1) return fallback;
  const value = argv[idx + 1];
  if (!value || value.startsWith("--")) return fallback;
  return value;
};

const SEED_TOTAL = parseInt(
  getArg("total", process.env.SEED_TOTAL || "2000"),
  10
);
const SHOULD_TRUNCATE = hasFlag("--truncate");
const DRY_RUN = hasFlag("--dry-run");
const BATCH_SIZE = parseInt(process.env.SEED_BATCH_SIZE || "500", 10);

const randomInt = (min, max) =>
  Math.floor(Math.random() * (max - min + 1)) + min;
const randomFloat = (min, max, precision = 4) =>
  Number((Math.random() * (max - min) + min).toFixed(precision));
const pick = (items) => items[randomInt(0, items.length - 1)];

const randomDateBetween = (start, end) => {
  const startMs = start.getTime();
  const endMs = end.getTime();
  return new Date(startMs + Math.random() * (endMs - startMs));
};

const runId = Date.now().toString().slice(-6);

const FIRST_NAMES = [
  "علی",
  "مریم",
  "رضا",
  "زهرا",
  "حسین",
  "نرگس",
  "محمد",
  "سارا",
  "امیر",
  "نگین",
  "آرش",
  "فاطمه",
  "مهدی",
  "الهام",
  "حامد",
  "سمانه",
];
const LAST_NAMES = [
  "محمدی",
  "حسینی",
  "رضایی",
  "کاظمی",
  "جعفری",
  "کریمی",
  "قاسمی",
  "احمدی",
  "موسوی",
  "رحیمی",
  "صادقی",
  "نوری",
  "اکبری",
  "صالحی",
];
const WEBSITES = [
  "faghihigold.ir",
  "gold-trading.local",
  "goldtrade.ir",
  "bazaar.gold",
  "goldline.ir",
];

const PRODUCT_TYPE_VALUES = Object.values(PRODUCT_TYPES);
const PRICE_SOURCE_VALUES = Object.values(PRICE_SOURCES);
const VIP_TIER_VALUES = Object.values(VIP_TIERS);

const PRODUCT_PRICE_RANGES = {
  full: [30000000, 45000000],
  half: [18000000, 28000000],
  quarter: [12000000, 20000000],
  farda: [29000000, 44000000],
  now: [29000000, 44000000],
};

const inferBasePrice = (productType) => {
  if (productType.includes("full")) {
    return randomInt(...PRODUCT_PRICE_RANGES.full);
  }
  if (productType.includes("half")) {
    return randomInt(...PRODUCT_PRICE_RANGES.half);
  }
  if (productType.includes("quarter")) {
    return randomInt(...PRODUCT_PRICE_RANGES.quarter);
  }
  if (productType.includes("farda") || productType.includes("pasfarda")) {
    return randomInt(...PRODUCT_PRICE_RANGES.farda);
  }
  if (productType.includes("now")) {
    return randomInt(...PRODUCT_PRICE_RANGES.now);
  }
  return randomInt(25000000, 40000000);
};

const buildOrderNumber = (index) => {
  const baseTime = Date.now() + Math.floor(index / 1000);
  const seq = String(index % 1000).padStart(3, "0");
  return `ORD-${String(baseTime).padStart(13, "0")}-${seq}`;
};

const createBatches = async (model, rows, options = {}) => {
  if (DRY_RUN) return;
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const chunk = rows.slice(i, i + BATCH_SIZE);
    await model.bulkCreate(chunk, options);
  }
};

const main = async () => {
  if (!Number.isFinite(SEED_TOTAL) || SEED_TOTAL <= 0) {
    throw new Error("Invalid seed total. Provide a positive number.");
  }

  await sequelize.authenticate();

  if (SHOULD_TRUNCATE && !DRY_RUN) {
    await OTPCode.destroy({ where: {}, truncate: true, cascade: true });
    await Notification.destroy({ where: {}, truncate: true, cascade: true });
    await Order.destroy({ where: {}, truncate: true, cascade: true });
    await Price.destroy({ where: {}, truncate: true, cascade: true });
    await Extension.destroy({ where: {}, truncate: true, cascade: true });
    await TradingFlag.destroy({ where: {}, truncate: true, cascade: true });
    await SystemSetting.destroy({ where: {}, truncate: true, cascade: true });
    await VIPConfig.destroy({ where: {}, truncate: true, cascade: true });
    await User.destroy({ where: {}, truncate: true, cascade: true });
  }

  const fixedCounts = {
    vipConfigs: VIP_TIER_VALUES.length,
    tradingFlags: PRODUCT_TYPE_VALUES.length,
    systemSettings: 10,
    extensions: 10,
  };
  const fixedTotal = Object.values(fixedCounts).reduce((a, b) => a + b, 0);
  const variableTotal = Math.max(SEED_TOTAL - fixedTotal, 0);

  const usersCount = Math.max(Math.floor(variableTotal * 0.25), 50);
  const ordersCount = Math.max(Math.floor(variableTotal * 0.45), 200);
  const pricesCount = Math.max(Math.floor(variableTotal * 0.15), 150);
  const notificationsCount = Math.max(Math.floor(variableTotal * 0.1), 50);
  const otpCount = Math.max(variableTotal - usersCount - ordersCount - pricesCount - notificationsCount, 30);

  const now = new Date();
  const past90Days = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
  const past30Days = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const past7Days = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const past2Days = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);

  const users = [];
  const usedPhones = new Set();

  for (let i = 0; i < usersCount; i += 1) {
    const firstName = pick(FIRST_NAMES);
    const lastName = pick(LAST_NAMES);
    const username = `user${runId}${i}`.slice(0, 50);

    let phone = "";
    while (!phone) {
      const candidate = `09${randomInt(100000000, 999999999)}`;
      if (!usedPhones.has(candidate)) {
        usedPhones.add(candidate);
        phone = candidate;
      }
    }

    const roleRoll = Math.random();
    const role =
      roleRoll < 0.02
        ? USER_ROLES.ADMIN
        : roleRoll < 0.04
          ? USER_ROLES.SUPER_ADMIN
          : roleRoll < 0.2
            ? USER_ROLES.VIP
            : USER_ROLES.USER;

    const isVip = role === USER_ROLES.VIP;
    const vipTier = isVip ? pick(VIP_TIER_VALUES) : null;

    users.push({
      username,
      password: "Password123!",
      full_name: `${firstName} ${lastName}`,
      phone,
      role,
      vip_tier: vipTier,
      vip_discount: vipTier ? randomFloat(0.001, 0.01, 4) : 0,
      user_fee: randomFloat(0.001, 0.006, 4),
      tax_percent: Math.random() < 0.2 ? randomFloat(0.03, 0.1, 4) : null,
      daily_limit: randomInt(50000000, 300000000),
      transaction_limit: randomInt(20000000, 100000000),
      is_active: Math.random() > 0.03,
      is_verified: Math.random() > 0.08,
      email_verified_at: Math.random() > 0.5 ? randomDateBetween(past90Days, now) : null,
      last_login_at: Math.random() > 0.2 ? randomDateBetween(past30Days, now) : null,
      last_login_ip: `192.168.${randomInt(0, 10)}.${randomInt(2, 254)}`,
      metadata: {
        referrer: Math.random() > 0.6 ? "campaign-2024" : "organic",
        source: Math.random() > 0.5 ? "web" : "mobile",
      },
      created_at: randomDateBetween(past90Days, past7Days),
      updated_at: randomDateBetween(past7Days, now),
    });
  }

  await createBatches(User, users, { individualHooks: true });

  const insertedUsers = await User.findAll({
    attributes: ["id", "user_fee", "vip_tier", "phone"],
    limit: usersCount,
    order: [["id", "ASC"]],
  });

  const extensions = Array.from({ length: fixedCounts.extensions }, (_, i) => ({
    ext_id: `ext-seed-${runId}-${i}`,
    name: `Extension ${i + 1}`,
    version: `1.${randomInt(0, 9)}.${randomInt(0, 9)}`,
    status: Math.random() > 0.1 ? "active" : "inactive",
    is_allowed: Math.random() > 0.05,
    last_seen_at: randomDateBetween(past7Days, now),
    last_heartbeat_at: randomDateBetween(past7Days, now),
    total_orders_processed: randomInt(10, 5000),
    successful_orders: randomInt(5, 4500),
    failed_orders: randomInt(0, 300),
    average_processing_time: randomInt(5, 120),
    metadata: {
      region: Math.random() > 0.5 ? "tehran" : "isfahan",
    },
    created_at: randomDateBetween(past90Days, past30Days),
    updated_at: randomDateBetween(past30Days, now),
  }));

  await createBatches(Extension, extensions, { ignoreDuplicates: true });

  const vipConfigs = VIP_TIER_VALUES.map((tier) => {
    const requirement = VIP_REQUIREMENTS[tier];
    return {
      tier,
      min_volume: requirement?.min_volume || randomInt(100000000, 50000000000),
      min_transactions: requirement?.min_transactions || randomInt(10, 1000),
      discount: requirement?.discount || randomFloat(0.001, 0.01, 4),
      benefits: {
        prioritySupport: tier !== VIP_TIERS.BRONZE,
        dedicatedManager: tier === VIP_TIERS.DIAMOND,
      },
      is_active: true,
      created_at: randomDateBetween(past90Days, past30Days),
      updated_at: randomDateBetween(past30Days, now),
    };
  });

  await createBatches(VIPConfig, vipConfigs, { ignoreDuplicates: true });

  const tradingFlags = PRODUCT_TYPE_VALUES.map((productType) => ({
    product_type: productType,
    is_enabled: Math.random() > 0.08,
    reason: Math.random() > 0.08 ? null : "تعطیلی موقت برای بروزرسانی قیمت",
    updated_by: null,
  }));

  await createBatches(TradingFlag, tradingFlags, { ignoreDuplicates: true });

  const systemSettings = [
    {
      key: "site_name",
      value: "فروشگاه طلا فقیهی",
      type: "string",
      description: "نام نمایش داده شده در وب‌سایت",
      is_public: true,
    },
    {
      key: "maintenance_mode",
      value: "false",
      type: "boolean",
      description: "حالت تعمیرات",
      is_public: true,
    },
    {
      key: "price_refresh_interval",
      value: "10000",
      type: "number",
      description: "بازه بروزرسانی قیمت‌ها (میلی‌ثانیه)",
      is_public: true,
    },
    {
      key: "support_phone",
      value: "02112345678",
      type: "string",
      description: "شماره پشتیبانی",
      is_public: true,
    },
    {
      key: "max_order_amount",
      value: "1000",
      type: "number",
      description: "حداکثر مقدار سفارش",
      is_public: true,
    },
    {
      key: "min_order_amount",
      value: "1",
      type: "number",
      description: "حداقل مقدار سفارش",
      is_public: true,
    },
    {
      key: "fee_rate_default",
      value: "0.002",
      type: "number",
      description: "کارمزد پیش‌فرض سیستم",
      is_public: true,
    },
    {
      key: "vip_enabled",
      value: "true",
      type: "boolean",
      description: "فعال بودن VIP",
      is_public: true,
    },
    {
      key: "telegram_channel",
      value: "@faghihigold",
      type: "string",
      description: "کانال تلگرام",
      is_public: true,
    },
    {
      key: "terms_version",
      value: "1.2",
      type: "string",
      description: "نسخه قوانین",
      is_public: true,
    },
  ];

  await createBatches(SystemSetting, systemSettings, { ignoreDuplicates: true });

  const orders = [];
  const extensionsIds = extensions.map((item) => item.ext_id);

  for (let i = 0; i < ordersCount; i += 1) {
    const user = pick(insertedUsers);
    const productType = pick(PRODUCT_TYPE_VALUES);
    const amount = randomInt(1, 200);
    const unitPrice = inferBasePrice(productType);
    const basePrice = unitPrice * amount;
    const systemFee = Math.round(basePrice * randomFloat(0.001, 0.003, 4));
    const userFee = Math.round(basePrice * (user.user_fee || 0.002));
    const vipDiscount = user.vip_tier ? Math.round(basePrice * 0.001) : 0;
    const totalPrice = basePrice + systemFee + userFee - vipDiscount;

    const statusRoll = Math.random();
    const status =
      statusRoll < 0.6
        ? ORDER_STATUS.COMPLETED
        : statusRoll < 0.75
          ? ORDER_STATUS.PROCESSING
          : statusRoll < 0.88
            ? ORDER_STATUS.PENDING
            : statusRoll < 0.95
              ? ORDER_STATUS.FAILED
              : statusRoll < 0.98
                ? ORDER_STATUS.CANCELLED
                : ORDER_STATUS.EXPIRED;

    let paymentStatus = PAYMENT_STATUS.PENDING;
    if (status === ORDER_STATUS.COMPLETED) paymentStatus = PAYMENT_STATUS.PAID;
    if (status === ORDER_STATUS.FAILED) paymentStatus = PAYMENT_STATUS.FAILED;
    if (status === ORDER_STATUS.CANCELLED) {
      paymentStatus = Math.random() > 0.5 ? PAYMENT_STATUS.REFUNDED : PAYMENT_STATUS.PENDING;
    }
    if (status === ORDER_STATUS.EXPIRED) paymentStatus = PAYMENT_STATUS.FAILED;

    const createdAt = randomDateBetween(past90Days, now);
    const processingAt =
      status === ORDER_STATUS.PROCESSING || status === ORDER_STATUS.COMPLETED || status === ORDER_STATUS.FAILED
        ? new Date(createdAt.getTime() + randomInt(1, 30) * 60 * 1000)
        : null;
    const completedAt =
      status === ORDER_STATUS.COMPLETED && processingAt
        ? new Date(processingAt.getTime() + randomInt(1, 20) * 60 * 1000)
        : null;
    const failedAt =
      status === ORDER_STATUS.FAILED && processingAt
        ? new Date(processingAt.getTime() + randomInt(1, 15) * 60 * 1000)
        : null;

    orders.push({
      order_number: buildOrderNumber(i),
      user_id: user.id,
      product_type: productType,
      amount,
      price_snapshot: unitPrice,
      base_price: basePrice,
      system_fee: systemFee,
      user_fee: userFee,
      vip_discount: vipDiscount,
      total_price: totalPrice,
      website: pick(WEBSITES),
      status,
      payment_status: paymentStatus,
      message: ORDER_STATUS_MESSAGES[status] || null,
      result: status === ORDER_STATUS.COMPLETED ? { ref: `OK-${runId}-${i}` } : null,
      processed_by_extension:
        status === ORDER_STATUS.COMPLETED || status === ORDER_STATUS.PROCESSING
          ? pick(extensionsIds)
          : null,
      processing_started_at: processingAt,
      completed_at: completedAt,
      failed_at: failedAt,
      metadata: {
        channel: Math.random() > 0.5 ? "web" : "mobile",
        source: "seed",
      },
      created_at: createdAt,
      updated_at: completedAt || failedAt || createdAt,
    });
  }

  await createBatches(Order, orders);

  const notifications = [];
  for (let i = 0; i < notificationsCount; i += 1) {
    const user = pick(insertedUsers);
    const relatedOrder = orders[randomInt(0, orders.length - 1)];
    const type = Math.random() > 0.6 ? "ORDER_STATUS" : "SYSTEM";
    const createdAt = randomDateBetween(past30Days, now);
    const isRead = Math.random() > 0.6;

    notifications.push({
      user_id: user.id,
      type,
      title:
        type === "ORDER_STATUS"
          ? "وضعیت سفارش بروزرسانی شد"
          : "اعلان سیستم",
      message:
        type === "ORDER_STATUS"
          ? `سفارش ${relatedOrder?.order_number} اکنون در وضعیت ${
              ORDER_STATUS_MESSAGES[relatedOrder?.status] || "ثبت شده"
            } است.`
          : "به‌روزرسانی سیستم انجام شد.",
      data:
        type === "ORDER_STATUS"
          ? {
              order_number: relatedOrder?.order_number,
              status: relatedOrder?.status,
            }
          : { source: "seed" },
      is_read: isRead,
      read_at: isRead ? randomDateBetween(createdAt, now) : null,
      created_at: createdAt,
      updated_at: createdAt,
    });
  }

  await createBatches(Notification, notifications);

  const otpCodes = [];
  for (let i = 0; i < otpCount; i += 1) {
    const user = pick(insertedUsers);
    const createdAt = randomDateBetween(past7Days, now);
    const expiresAt = new Date(createdAt.getTime() + 5 * 60 * 1000);
    const statusRoll = Math.random();
    const status =
      statusRoll < 0.7 ? "verified" : statusRoll < 0.85 ? "sent" : "expired";

    const fallbackPhone = `09${randomInt(100000000, 999999999)}`;
    otpCodes.push({
      user_id: Math.random() > 0.2 ? user.id : null,
      phone: user?.phone || fallbackPhone,
      code: String(randomInt(100000, 999999)),
      purpose: Math.random() > 0.8 ? "register" : "login",
      status,
      attempts: status === "verified" ? randomInt(0, 2) : randomInt(0, 5),
      resend_count: randomInt(1, 3),
      expires_at: expiresAt,
      verified_at: status === "verified" ? randomDateBetween(createdAt, expiresAt) : null,
      metadata: { source: "seed" },
      created_at: createdAt,
      updated_at: createdAt,
    });
  }

  await createBatches(OTPCode, otpCodes);

  const prices = [];
  const perProduct = Math.max(Math.floor(pricesCount / PRODUCT_TYPE_VALUES.length), 2);
  PRODUCT_TYPE_VALUES.forEach((productType) => {
    const base = inferBasePrice(productType);
    const bestSource = pick(PRICE_SOURCE_VALUES);

    for (let i = 0; i < perProduct; i += 1) {
      const source = pick(PRICE_SOURCE_VALUES);
      const variance = randomInt(-300000, 300000);
      const value = Math.max(base + variance, 1000000);
      const scrapedAt = randomDateBetween(past2Days, now);

      prices.push({
        product_type: productType,
        source,
        value,
        is_best_price: source === bestSource && i === perProduct - 1,
        raw_data: JSON.stringify({ source, value }),
        metadata: { source: "seed" },
        scraped_at: scrapedAt,
        created_at: scrapedAt,
      });
    }
  });

  await createBatches(Price, prices);

  await sequelize.close();

  console.log(
    `Seed complete. Users=${usersCount}, Orders=${ordersCount}, Prices=${prices.length}, Notifications=${notificationsCount}, OTP=${otpCount}`
  );
};

main().catch((error) => {
  console.error("Seed failed:", error);
  sequelize.close().finally(() => process.exit(1));
});
