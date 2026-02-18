jest.mock("../../../src/utils/logger", () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
}));

jest.mock("../../../src/services/pricing/priceCache", () => ({
  getPrice: jest.fn(),
}));

jest.mock("../../../src/services/pricing/priceCalculator", () => ({
  validateOrderPrice: jest.fn(),
}));

jest.mock("../../../src/services/trading/tradingStatusService", () => ({
  getStatus: jest.fn(),
}));

jest.mock("../../../src/services/order/orderProcessor", () => ({
  getUserOrderStats: jest.fn(),
}));

jest.mock("../../../src/models", () => ({
  SystemSetting: {
    getMultiple: jest.fn(),
  },
}));

const { ORDER_STATUS } = require("../../../src/config/constants");
const priceCache = require("../../../src/services/pricing/priceCache");
const priceCalculator = require("../../../src/services/pricing/priceCalculator");
const tradingStatusService = require("../../../src/services/trading/tradingStatusService");
const orderProcessor = require("../../../src/services/order/orderProcessor");
const { SystemSetting } = require("../../../src/models");
const orderValidator = require("../../../src/services/order/orderValidator");

describe("services/order/orderValidator", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it("validateOrderCreation returns market-closed error immediately", async () => {
    tradingStatusService.getStatus.mockResolvedValue({ isOpen: false });

    const result = await orderValidator.validateOrderCreation(
      { product_type: "buy_full", amount: 1, price_snapshot: 100, total_price: 100 },
      { id: 1 }
    );

    expect(result.valid).toBe(false);
    expect(result.errors[0]).toEqual(
      expect.objectContaining({ field: "general" })
    );
    expect(priceCache.getPrice).not.toHaveBeenCalled();
  });

  it("validateOrderCreation succeeds for valid order payload", async () => {
    tradingStatusService.getStatus.mockResolvedValue({ isOpen: true });
    priceCache.getPrice.mockResolvedValue({ value: 1_000_000, isAvailable: true });
    priceCalculator.validateOrderPrice.mockReturnValue({ valid: true });

    jest
      .spyOn(orderValidator, "checkPurchaseLimits")
      .mockResolvedValue({ valid: true });
    jest.spyOn(orderValidator, "checkUserBalance").mockResolvedValue({ valid: true });

    const result = await orderValidator.validateOrderCreation(
      {
        product_type: "buy_full",
        amount: 2,
        price_snapshot: 1_000_000,
        total_price: 2_010_000,
      },
      { id: 2 }
    );

    expect(result).toEqual({ valid: true, errors: [] });
  });

  it("validateOrderCreation reports price mismatch errors", async () => {
    tradingStatusService.getStatus.mockResolvedValue({ isOpen: true });
    priceCache.getPrice.mockResolvedValue({ value: 1_100_000, isAvailable: true });
    priceCalculator.validateOrderPrice.mockReturnValue({
      valid: false,
      message: "قیمت تغییر کرده است",
    });

    jest
      .spyOn(orderValidator, "checkPurchaseLimits")
      .mockResolvedValue({ valid: true });
    jest.spyOn(orderValidator, "checkUserBalance").mockResolvedValue({ valid: true });

    const result = await orderValidator.validateOrderCreation(
      {
        product_type: "buy_full",
        amount: 1,
        price_snapshot: 1_000_000,
        total_price: 1_000_000,
      },
      { id: 3 }
    );

    expect(result.valid).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "price_snapshot" }),
      ])
    );
  });

  it("checkPurchaseLimits bypasses checks for super admin", async () => {
    const user = { id: 9, isSuperAdmin: () => true };
    const result = await orderValidator.checkPurchaseLimits(user, {
      total_price: 1_000_000_000,
    });

    expect(result).toEqual({ valid: true });
    expect(orderProcessor.getUserOrderStats).not.toHaveBeenCalled();
  });

  it("checkPurchaseLimits rejects when transaction limit is exceeded", async () => {
    orderProcessor.getUserOrderStats.mockResolvedValue({ total_volume: 0 });
    SystemSetting.getMultiple.mockResolvedValue({});

    const result = await orderValidator.checkPurchaseLimits(
      {
        id: 4,
        isSuperAdmin: () => false,
        daily_limit: 10_000_000,
        transaction_limit: 1_000_000,
      },
      { total_price: 2_000_000 }
    );

    expect(result.valid).toBe(false);
    expect(result.message).toContain("محدودیت تراکنش");
  });

  it("checkPurchaseLimits rejects when daily limit is exceeded", async () => {
    orderProcessor.getUserOrderStats.mockResolvedValue({ total_volume: 9_500_000 });
    SystemSetting.getMultiple.mockResolvedValue({});

    const result = await orderValidator.checkPurchaseLimits(
      {
        id: 5,
        isSuperAdmin: () => false,
        daily_limit: 10_000_000,
        transaction_limit: 6_000_000,
      },
      { total_price: 600_000 }
    );

    expect(result).toEqual(
      expect.objectContaining({
        valid: false,
        message: "مبلغ سفارش از محدودیت روزانه شما تجاوز می‌کند",
      })
    );
  });

  it("validateOrderCancellation enforces owner and pending status", () => {
    const result = orderValidator.validateOrderCancellation(
      { user_id: 1, status: ORDER_STATUS.PROCESSING },
      { id: 2 }
    );

    expect(result.valid).toBe(false);
    expect(result.errors).toHaveLength(2);
  });

  it("isValidStatusTransition allows only configured transitions", () => {
    expect(
      orderValidator.isValidStatusTransition(
        ORDER_STATUS.PENDING,
        ORDER_STATUS.PROCESSING
      )
    ).toBe(true);

    expect(
      orderValidator.isValidStatusTransition(
        ORDER_STATUS.COMPLETED,
        ORDER_STATUS.PENDING
      )
    ).toBe(false);
  });
});
