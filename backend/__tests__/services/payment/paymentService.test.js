jest.mock("../../../src/utils/logger", () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
}));

jest.mock("../../../src/config/redis", () => {
  const redisClient = {
    set: jest.fn(),
    del: jest.fn(),
  };

  return {
    redisClient,
    REDIS_KEYS: {
      ORDER_CREATION_LOCK: (userId) => `order:create:lock:${userId}`,
      PAYMENT_LOCK: (reference) => `payment:ref:${reference}`,
    },
  };
});

const { redisClient } = require("../../../src/config/redis");
const { TIMEOUTS } = require("../../../src/config/constants");
const paymentService = require("../../../src/services/payment/paymentService");

describe("services/payment/paymentService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("acquireOrderLock returns true when Redis lock is acquired", async () => {
    redisClient.set.mockResolvedValue("OK");

    const result = await paymentService.acquireOrderLock(42, 7000);

    expect(redisClient.set).toHaveBeenCalledWith(
      "order:create:lock:42",
      "locked",
      "PX",
      7000,
      "NX"
    );
    expect(result).toBe(true);
  });

  it("acquireOrderLock returns false when Redis fails", async () => {
    redisClient.set.mockRejectedValue(new Error("redis down"));

    const result = await paymentService.acquireOrderLock(7);

    expect(result).toBe(false);
  });

  it("verifyAndLockPaymentReference rejects empty reference", async () => {
    const result = await paymentService.verifyAndLockPaymentReference("", 1000, 1);
    expect(result).toEqual({
      valid: false,
      message: "مرجع پرداخت الزامی است",
    });
    expect(redisClient.set).not.toHaveBeenCalled();
  });

  it("verifyAndLockPaymentReference detects duplicate reference", async () => {
    redisClient.set.mockResolvedValue(null);

    const result = await paymentService.verifyAndLockPaymentReference("ABC123", 1000, 1);

    expect(redisClient.set).toHaveBeenCalledWith(
      "payment:ref:ABC123",
      expect.any(String),
      "EX",
      TIMEOUTS.PAYMENT_REFERENCE_TTL,
      "NX"
    );
    expect(result).toEqual({
      valid: false,
      message: "این مرجع پرداخت قبلاً استفاده شده است",
    });
  });

  it("verifyAndLockPaymentReference returns valid for new reference", async () => {
    redisClient.set.mockResolvedValue("OK");

    const result = await paymentService.verifyAndLockPaymentReference(
      "PAY-2026-01",
      2000,
      3
    );

    expect(result).toEqual({ valid: true });
  });

  it("releaseOrderLock deletes user lock key", async () => {
    redisClient.del.mockResolvedValue(1);
    await paymentService.releaseOrderLock(50);
    expect(redisClient.del).toHaveBeenCalledWith("order:create:lock:50");
  });

  it("releasePaymentReference is no-op for empty reference", async () => {
    await paymentService.releasePaymentReference("");
    expect(redisClient.del).not.toHaveBeenCalled();
  });
});
