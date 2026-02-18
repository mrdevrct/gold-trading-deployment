jest.mock("../../../src/utils/logger", () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
}));

jest.mock("../../../src/services/pricing/priceCache", () => ({
  getPrice: jest.fn(),
}));

const priceCache = require("../../../src/services/pricing/priceCache");
const priceCalculator = require("../../../src/services/pricing/priceCalculator");

describe("services/pricing/priceCalculator", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("calculateFinalPrice applies user fee, vip discount, and tax", () => {
    const result = priceCalculator.calculateFinalPrice(
      1_000_000,
      { id: 7, user_fee: 0.01, vip_discount: 0.002, tax_percent: 0.05 },
      { system_fee: 0.005, tax_percent: 0.001 }
    );

    expect(result).toEqual(
      expect.objectContaining({
        basePrice: 1_000_000,
        systemFee: 0.005,
        userFee: 0.01,
        vipDiscount: 0.002,
        taxPercent: 0.05,
        taxAmount: 50_000,
        finalPrice: 1_058_000,
      })
    );
  });

  it("calculateDetailedBreakdown returns deterministic fee sections", () => {
    const result = priceCalculator.calculateDetailedBreakdown(
      500_000,
      { id: 8, user_fee: 0.01, vip_discount: 0.002, tax_percent: 0.003 },
      { system_fee: 0.005 },
      3
    );

    expect(result).toEqual(
      expect.objectContaining({
        basePrice: 500_000,
        systemFee: 2_500,
        userFee: 5_000,
        vipDiscount: 1_000,
        taxAmount: 1_500,
        finalPricePerUnit: 505_500,
        amount: 3,
        totalPrice: 1_516_500,
      })
    );
    expect(result.fees).toEqual(
      expect.objectContaining({
        systemFeePercent: "0.50%",
        userFeePercent: "1.00%",
        vipDiscountPercent: "0.20%",
        taxPercent: "0.30%",
      })
    );
  });

  it("calculateOrderPrice returns enriched payload when price exists", async () => {
    priceCache.getPrice.mockResolvedValue({
      value: 100_000,
      isAvailable: true,
      source: "site2",
      timestamp: "2026-01-01T00:00:00.000Z",
    });

    const result = await priceCalculator.calculateOrderPrice(
      "buy_full",
      2,
      { id: 12, user_fee: 0.01, vip_discount: 0.001, tax_percent: 0 },
      { system_fee: 0.005 }
    );

    expect(priceCache.getPrice).toHaveBeenCalledWith("buy_full");
    expect(result).toEqual(
      expect.objectContaining({
        productType: "buy_full",
        amount: 2,
        basePrice: 100_000,
        totalPrice: 201_800,
        priceSource: "site2",
        priceTimestamp: "2026-01-01T00:00:00.000Z",
      })
    );
  });

  it("calculateOrderPrice throws when price is unavailable", async () => {
    priceCache.getPrice.mockResolvedValue(null);

    await expect(
      priceCalculator.calculateOrderPrice(
        "buy_full",
        1,
        { id: 1, user_fee: 0.01, vip_discount: 0, tax_percent: 0 },
        { system_fee: 0.005 }
      )
    ).rejects.toThrow("Price not available");
  });

  it("validateOrderPrice rejects values above max difference", () => {
    const result = priceCalculator.validateOrderPrice(1050, 1000, 1);
    expect(result.valid).toBe(false);
    expect(result.reason).toBe("PRICE_CHANGED");
  });
});
