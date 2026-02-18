const {
  calculateFinalPrice,
  calculatePriceBreakdown,
  calculateVIPTier,
  isPriceFresh,
  generateOrderNumber,
  retryWithBackoff,
} = require("../src/utils/helpers");
const { VIP_REQUIREMENTS } = require("../src/config/constants");

describe("utils/helpers", () => {
  describe("calculateFinalPrice", () => {
    it("uses user fee minus vip discount plus tax", () => {
      const basePrice = 1_000_000;
      const total = calculateFinalPrice(basePrice, 0.01, 0.02, 0.005, 0.01);
      // base + ((0.02 - 0.005) * base) + (0.01 * base)
      expect(total).toBe(Math.round(basePrice * 1.025));
    });

    it("handles numeric strings (from DECIMAL columns) without NaN", () => {
      const total = calculateFinalPrice(
        "120541000",
        "0.005",
        "0.0020",
        "0.0000",
        "0.001"
      );

      expect(total).toBe(Math.round(120_541_000 * 1.003));
    });

    it("never allows negative net fee when vip discount is higher than user fee", () => {
      const total = calculateFinalPrice(500_000, 0.02, 0.001, 0.01, 0);
      expect(total).toBe(500_000);
    });
  });

  describe("calculatePriceBreakdown", () => {
    it("returns detailed fee breakdown for the requested amount", () => {
      const breakdown = calculatePriceBreakdown(
        500_000,
        0.01,
        0.01,
        0.002,
        0.003,
        3
      );

      expect(breakdown).toEqual(
        expect.objectContaining({
          basePrice: 500_000,
          systemFee: 5_000,
          userFee: 5_000,
          vipDiscount: 1_000,
          taxAmount: 1_500,
          netFees: 4_000,
          finalPricePerUnit: 505_500,
          totalPrice: 1_516_500,
          amount: 3,
        })
      );
    });

    it("coerces string inputs to numbers for calculations", () => {
      const breakdown = calculatePriceBreakdown(
        "100000",
        "0.01",
        "0.002",
        "0",
        "0.001",
        "2"
      );

      expect(breakdown).toEqual(
        expect.objectContaining({
          basePrice: 100_000,
          finalPricePerUnit: 100_300,
          amount: 2,
          totalPrice: 200_600,
        })
      );
    });

    it("clamps net fees to zero when vip discount exceeds user fee", () => {
      const breakdown = calculatePriceBreakdown(100_000, 0.005, 0.001, 0.01, 0, 1);
      expect(breakdown.netFees).toBe(0);
      expect(breakdown.finalPricePerUnit).toBe(100_000);
      expect(breakdown.totalPrice).toBe(100_000);
    });

    it("rounds total price for decimal gold amounts to keep BIGINT-safe values", () => {
      const breakdown = calculatePriceBreakdown(
        46_613_909,
        0.005,
        0.005,
        0,
        0,
        0.43120103426957753
      );

      expect(Number.isInteger(breakdown.finalPricePerUnit)).toBe(true);
      expect(Number.isInteger(breakdown.totalPrice)).toBe(true);
    });
  });

  describe("calculateVIPTier", () => {
    it("returns the highest tier the user qualifies for", () => {
      const vipData = calculateVIPTier(
        VIP_REQUIREMENTS.platinum.min_volume + 1,
        VIP_REQUIREMENTS.platinum.min_transactions + 10,
        VIP_REQUIREMENTS
      );

      expect(vipData).toEqual(
        expect.objectContaining({
          tier: "platinum",
          discount: VIP_REQUIREMENTS.platinum.discount,
        })
      );
    });

    it("returns null if thresholds are not met", () => {
      expect(calculateVIPTier(0, 0, VIP_REQUIREMENTS)).toBeNull();
    });
  });

  describe("isPriceFresh", () => {
    it("accepts timestamps newer than TTL", () => {
      const recent = new Date(Date.now() - 5 * 1000).toISOString();
      expect(isPriceFresh(recent, 10)).toBe(true);
    });

    it("rejects stale timestamps", () => {
      const stale = new Date(Date.now() - 40 * 1000).toISOString();
      expect(isPriceFresh(stale, 10)).toBe(false);
    });
  });

  describe("generateOrderNumber", () => {
    it("produces unique order ids following ORD-<timestamp>-<random>", () => {
      const first = generateOrderNumber();
      const second = generateOrderNumber();

      expect(first).toMatch(/^ORD-\d{13}-\d{3}$/);
      expect(second).toMatch(/^ORD-\d{13}-\d{3}$/);
      expect(first).not.toBe(second);
    });
  });

  describe("retryWithBackoff", () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    it("stops at max retries and throws last error", async () => {
      jest.useFakeTimers();
      const fn = jest.fn().mockRejectedValue(new Error("always fails"));

      const promise = retryWithBackoff(fn, 3, 10);
      const rejectionAssertion = expect(promise).rejects.toThrow("always fails");
      await jest.advanceTimersByTimeAsync(100);

      await rejectionAssertion;
      expect(fn).toHaveBeenCalledTimes(3);
    });

    it("returns as soon as an attempt succeeds", async () => {
      jest.useFakeTimers();
      const fn = jest
        .fn()
        .mockRejectedValueOnce(new Error("transient"))
        .mockResolvedValueOnce("ok");

      const promise = retryWithBackoff(fn, 5, 10);
      await jest.advanceTimersByTimeAsync(20);

      await expect(promise).resolves.toBe("ok");
      expect(fn).toHaveBeenCalledTimes(2);
    });
  });
});
