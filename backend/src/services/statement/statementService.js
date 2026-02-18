const { Op } = require("sequelize");
const { Order } = require("../../models");
const {
  ORDER_STATUS,
  PRODUCT_TYPES,
  PRODUCT_NAMES,
} = require("../../config/constants");
const logger = require("../../utils/logger");

// نگاشت وزن تقریبی هر محصول به گرم (قابل تنظیم در صورت تغییر)
const GOLD_WEIGHT_MAP = {
  [PRODUCT_TYPES.BUY_FULL]: 8.133,
  [PRODUCT_TYPES.SELL_FULL]: 8.133,
  [PRODUCT_TYPES.BUY_OLDFULL]: 8.133,
  [PRODUCT_TYPES.SELL_OLDFULL]: 8.133,
  [PRODUCT_TYPES.BUY_HALF]: 4.066,
  [PRODUCT_TYPES.SELL_HALF]: 4.066,
  [PRODUCT_TYPES.BUY_OLDHALF]: 4.066,
  [PRODUCT_TYPES.SELL_OLDHALF]: 4.066,
  [PRODUCT_TYPES.BUY_QUARTER]: 2.033,
  [PRODUCT_TYPES.SELL_QUARTER]: 2.033,
  [PRODUCT_TYPES.BUY_OLDQUARTER]: 2.033,
  [PRODUCT_TYPES.SELL_OLDQUARTER]: 2.033,
  // سایر حالات (فردا/پس‌فردا/فوری) را به عنوان یک سکه کامل در نظر می‌گیریم مگر اینکه داده دقیق موجود شود
  [PRODUCT_TYPES.BUY_FARDA]: 8.133,
  [PRODUCT_TYPES.SELL_FARDA]: 8.133,
  [PRODUCT_TYPES.BUY_PASFARDA]: 8.133,
  [PRODUCT_TYPES.SELL_PASFARDA]: 8.133,
  [PRODUCT_TYPES.BUY_NOW]: 8.133,
  [PRODUCT_TYPES.SELL_NOW]: 8.133,
};

// محدوده‌های زمانی پیش‌فرض
const RANGE_TO_DAYS = {
  "3d": 3,
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

class StatementService {
  /**
   * دریافت صورتحساب کاربر با محدوده زمانی و صفحه‌بندی
   */
  async getUserStatement({
    userId,
    range = "7d",
    from,
    to,
    page = 1,
    pageSize = 50,
  }) {
    const { fromDate, toDate, normalizedRange } = this.resolveRange({
      range,
      from,
      to,
    });

    // فقط سفارشات تکمیل‌شده در بازه
    const orders = await Order.findAll({
      where: {
        user_id: userId,
        status: ORDER_STATUS.COMPLETED,
        created_at: {
          [Op.between]: [fromDate, toDate],
        },
      },
      order: [["created_at", "ASC"]],
    });

    const allRows = [];
    let goldBalance = 0;
    let moneyBalance = 0;

    for (const order of orders) {
      const isBuy = order.product_type.startsWith("buy");
      const weight = GOLD_WEIGHT_MAP[order.product_type] || 0;
      const goldAmount = Number((order.amount * weight).toFixed(3));
      const moneyAmount = order.total_price;

      const goldDebit = isBuy ? 0 : goldAmount;
      const goldCredit = isBuy ? goldAmount : 0;
      const moneyDebit = isBuy ? moneyAmount : 0;
      const moneyCredit = isBuy ? 0 : moneyAmount;

      goldBalance = Number((goldBalance + goldCredit - goldDebit).toFixed(3));
      moneyBalance = moneyBalance + moneyCredit - moneyDebit;

      allRows.push({
        id: `order-${order.id}`,
        date: order.created_at,
        documentNumber: order.order_number,
        description: this.buildDescription(order),
        goldDebit,
        goldCredit,
        goldBalance,
        moneyDebit,
        moneyCredit,
        moneyBalance,
      });
    }

    const offset = (page - 1) * pageSize;
    const items = allRows.slice(offset, offset + pageSize);
    const total = allRows.length;
    const totalPages = Math.ceil(total / pageSize) || 1;

    return {
      range: normalizedRange,
      from: fromDate,
      to: toDate,
      items,
      pagination: {
        page,
        pageSize,
        total,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1,
      },
    };
  }

  /**
   * محاسبه بازه زمانی بر اساس range/from/to
   */
  resolveRange({ range, from, to }) {
    let normalizedRange = range;
    let fromDate;
    let toDate;

    const now = new Date();

    if (from && to) {
      fromDate = new Date(from);
      toDate = new Date(to);
      normalizedRange = "custom";
    } else {
      const days = RANGE_TO_DAYS[range] || RANGE_TO_DAYS["7d"];
      normalizedRange = RANGE_TO_DAYS[range] ? range : "7d";
      toDate = now;
      fromDate = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    }

    return { fromDate, toDate, normalizedRange };
  }

  /**
   * توضیح خوانا برای سطر
   */
  buildDescription(order) {
    const productName = PRODUCT_NAMES[order.product_type] || order.product_type;
    return `${order.order_number} - ${productName}`;
  }
}

module.exports = new StatementService();
