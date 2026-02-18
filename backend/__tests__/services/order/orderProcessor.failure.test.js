jest.mock("../../../src/utils/logger", () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  logError: jest.fn(),
  logOrder: jest.fn(),
}));

jest.mock("../../../src/config/redis", () => ({
  redisOps: {
    acquireLock: jest.fn(),
    releaseLock: jest.fn(),
    del: jest.fn(),
    setex: jest.fn(),
    get: jest.fn(),
  },
  REDIS_KEYS: {
    ORDER_PROCESSING: (orderId) => `order:processing:${orderId}`,
  },
}));

jest.mock("../../../src/config/database", () => ({
  sequelize: {
    transaction: jest.fn(),
  },
}));

jest.mock("../../../src/models/Order", () => ({
  findOne: jest.fn(),
}));

jest.mock("../../../src/services/websocket/notificationSocket", () => ({
  sendNotification: jest.fn(),
  notifyAdminsOrderUpdate: jest.fn(),
  notifyOrderCreated: jest.fn(),
  notifyAdminsOrderCreated: jest.fn(),
}));

const { redisOps } = require("../../../src/config/redis");
const { sequelize } = require("../../../src/config/database");
const Order = require("../../../src/models/Order");
const orderProcessor = require("../../../src/services/order/orderProcessor");

describe("services/order/orderProcessor.updateOrderStatus failure scenarios", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("throws after lock contention retries are exhausted", async () => {
    jest.useFakeTimers();
    redisOps.acquireLock.mockResolvedValue(false);

    const promise = orderProcessor.updateOrderStatus("ORD-LOCK", {
      status: "completed",
    });
    const rejectionAssertion = expect(promise).rejects.toThrow(
      "Order is currently being processed, please try again"
    );

    await jest.advanceTimersByTimeAsync(2200);

    await rejectionAssertion;
    expect(redisOps.acquireLock).toHaveBeenCalledTimes(10);
    expect(sequelize.transaction).not.toHaveBeenCalled();
    expect(redisOps.releaseLock).not.toHaveBeenCalled();
  });

  it("rolls back transaction and releases lock when save fails", async () => {
    redisOps.acquireLock.mockResolvedValue(true);
    redisOps.releaseLock.mockResolvedValue(true);

    const transaction = {
      commit: jest.fn(),
      rollback: jest.fn(),
    };
    sequelize.transaction.mockResolvedValue(transaction);

    const saveError = new Error("db write failed");
    const order = {
      order_number: "ORD-ROLLBACK",
      user_id: 10,
      status: "processing",
      payment_status: "paid",
      save: jest.fn().mockRejectedValue(saveError),
    };
    Order.findOne.mockResolvedValue(order);

    await expect(
      orderProcessor.updateOrderStatus("ORD-ROLLBACK", {
        status: "failed",
        message: "extension timeout",
      })
    ).rejects.toThrow("db write failed");

    expect(transaction.rollback).toHaveBeenCalledTimes(1);
    expect(transaction.commit).not.toHaveBeenCalled();
    expect(redisOps.releaseLock).toHaveBeenCalledWith("lock:order:ORD-ROLLBACK");
  });

  it("rolls back and releases lock when order does not exist", async () => {
    redisOps.acquireLock.mockResolvedValue(true);
    redisOps.releaseLock.mockResolvedValue(true);

    const transaction = {
      commit: jest.fn(),
      rollback: jest.fn(),
    };
    sequelize.transaction.mockResolvedValue(transaction);
    Order.findOne.mockResolvedValue(null);

    await expect(
      orderProcessor.updateOrderStatus("ORD-MISSING", {
        status: "completed",
      })
    ).rejects.toThrow("Order not found");

    expect(transaction.rollback).toHaveBeenCalledTimes(1);
    expect(transaction.commit).not.toHaveBeenCalled();
    expect(redisOps.releaseLock).toHaveBeenCalledWith("lock:order:ORD-MISSING");
  });
});
