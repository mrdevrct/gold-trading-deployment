const { EventEmitter } = require("events");

jest.mock("../../../src/utils/logger", () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  logError: jest.fn(),
  logOrder: jest.fn(),
}));

jest.mock("../../../src/config/redis", () => {
  const redisClient = {
    scanStream: jest.fn(),
    mget: jest.fn(),
    llen: jest.fn(),
    lrange: jest.fn(),
  };

  return {
    redisClient,
    redisOps: {
      lpush: jest.fn(),
      del: jest.fn(),
      brpop: jest.fn(),
    },
    REDIS_KEYS: {
      ORDER_QUEUE: "order:queue",
      ORDER_PROCESSING: (orderId) => `order:processing:${orderId}`,
    },
  };
});

jest.mock("../../../src/services/websocket/orderSocket", () => ({
  getAvailableExtension: jest.fn(),
  sendOrderExecution: jest.fn(),
  getActiveConnectionsCount: jest.fn(() => 0),
}));

jest.mock("../../../src/services/order/orderProcessor", () => ({
  markOrderAsProcessing: jest.fn(),
  updateOrderStatus: jest.fn(),
}));

jest.mock("../../../src/models/Order", () => ({
  findAll: jest.fn(),
  update: jest.fn(),
}));

jest.mock("../../../src/models/User", () => ({}));

const { redisClient, redisOps } = require("../../../src/config/redis");
const { ORDER_STATUS } = require("../../../src/config/constants");
const orderSocket = require("../../../src/services/websocket/orderSocket");
const orderProcessor = require("../../../src/services/order/orderProcessor");
const Order = require("../../../src/models/Order");
const orderQueue = require("../../../src/services/order/orderQueue");

const makeScanStream = (keys) => {
  const emitter = new EventEmitter();
  process.nextTick(() => {
    if (keys?.length) {
      emitter.emit("data", keys);
    }
    emitter.emit("end");
  });
  return emitter;
};

describe("services/order/orderQueue timeout-retry behavior", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it("dispatchNow returns false when no extension is available", async () => {
    orderSocket.getAvailableExtension.mockResolvedValue(null);

    const result = await orderQueue.dispatchNow({ order_number: "ORD-1" });

    expect(result).toBe(false);
    expect(orderProcessor.markOrderAsProcessing).not.toHaveBeenCalled();
  });

  it("dispatchNow succeeds when extension accepts order", async () => {
    orderSocket.getAvailableExtension.mockResolvedValue("ext-1");
    orderProcessor.markOrderAsProcessing.mockResolvedValue({
      order_number: "ORD-1",
      user_id: 5,
      product_type: "buy_full",
      amount: 1,
      total_price: 1000000,
      website: "site",
      status: ORDER_STATUS.PROCESSING,
      created_at: "2026-01-01T00:00:00.000Z",
    });
    orderSocket.sendOrderExecution.mockResolvedValue(true);

    const result = await orderQueue.dispatchNow(
      { order_number: "ORD-1" },
      { full_name: "Ali" }
    );

    expect(result).toBe(true);
    expect(orderProcessor.markOrderAsProcessing).toHaveBeenCalledWith(
      "ORD-1",
      "ext-1"
    );
    expect(orderSocket.sendOrderExecution).toHaveBeenCalledWith(
      "ext-1",
      expect.objectContaining({
        order_id: "ORD-1",
        user_full_name: "Ali",
      })
    );
  });

  it("dispatchNow reverts processing state when send fails", async () => {
    orderSocket.getAvailableExtension.mockResolvedValue("ext-2");
    orderProcessor.markOrderAsProcessing.mockResolvedValue({
      order_number: "ORD-2",
      user_id: 10,
      product_type: "buy_half",
      amount: 2,
      total_price: 2000000,
      website: "site",
      status: ORDER_STATUS.PROCESSING,
      created_at: "2026-01-01T00:00:00.000Z",
    });
    orderSocket.sendOrderExecution.mockResolvedValue(false);
    Order.update.mockResolvedValue([1]);
    redisOps.del.mockResolvedValue(true);

    const result = await orderQueue.dispatchNow({ order_number: "ORD-2" });

    expect(result).toBe(false);
    expect(Order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        status: ORDER_STATUS.PENDING,
        processed_by_extension: null,
      }),
      { where: { order_number: "ORD-2" } }
    );
    expect(redisOps.del).toHaveBeenCalledWith("order:processing:ORD-2");
  });

  it("processOrder re-queues order when no extension is available", async () => {
    orderSocket.getAvailableExtension.mockResolvedValue(null);
    const enqueueSpy = jest.spyOn(orderQueue, "enqueue").mockResolvedValue(true);

    await orderQueue.processOrder({
      order_id: "ORD-3",
      user_id: 14,
      full_name: "Requeue User",
    });

    expect(enqueueSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        order_number: "ORD-3",
        user_id: 14,
      })
    );
  });

  it("processOrder retries failed sends by re-queuing that order", async () => {
    orderSocket.getAvailableExtension.mockResolvedValue("ext-3");
    Order.findAll.mockResolvedValue([
      {
        order_number: "ORD-A",
        user_id: 20,
        product_type: "buy_full",
        amount: 1,
        total_price: 1000000,
        website: null,
        status: ORDER_STATUS.PENDING,
        created_at: "2026-01-01T00:00:00.000Z",
        user: { full_name: "User A" },
      },
      {
        order_number: "ORD-B",
        user_id: 20,
        product_type: "buy_half",
        amount: 2,
        total_price: 2000000,
        website: null,
        status: ORDER_STATUS.PENDING,
        created_at: "2026-01-01T00:00:00.000Z",
        user: { full_name: "User A" },
      },
    ]);
    orderProcessor.markOrderAsProcessing.mockImplementation(async (orderId) => ({
      order_number: orderId,
      user_id: 20,
      product_type: orderId === "ORD-A" ? "buy_full" : "buy_half",
      amount: orderId === "ORD-A" ? 1 : 2,
      total_price: orderId === "ORD-A" ? 1000000 : 2000000,
      website: null,
      status: ORDER_STATUS.PROCESSING,
      created_at: "2026-01-01T00:00:00.000Z",
      user: { full_name: "User A" },
    }));
    orderSocket.sendOrderExecution
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    const enqueueSpy = jest.spyOn(orderQueue, "enqueue").mockResolvedValue(true);

    await orderQueue.processOrder({
      order_id: "ORD-INIT",
      user_id: 20,
      full_name: "User A",
    });

    expect(orderProcessor.markOrderAsProcessing).toHaveBeenCalledTimes(2);
    expect(orderSocket.sendOrderExecution).toHaveBeenCalledTimes(2);
    expect(enqueueSpy).toHaveBeenCalledWith(
      expect.objectContaining({ order_number: "ORD-B" })
    );
  });

  it("expireProcessingOrders marks only stale processing orders as failed", async () => {
    const now = Date.now();
    redisClient.scanStream.mockReturnValue(
      makeScanStream(["order:processing:ORD-OLD", "order:processing:ORD-NEW"])
    );
    redisClient.mget.mockResolvedValue([
      JSON.stringify({
        orderId: "ORD-OLD",
        extensionId: "ext-1",
        startedAt: now - 70_000,
      }),
      JSON.stringify({
        orderId: "ORD-NEW",
        extensionId: "ext-1",
        startedAt: now - 5_000,
      }),
    ]);

    await orderQueue.expireProcessingOrders();

    expect(orderProcessor.updateOrderStatus).toHaveBeenCalledTimes(1);
    expect(orderProcessor.updateOrderStatus).toHaveBeenCalledWith("ORD-OLD", {
      status: ORDER_STATUS.FAILED,
      message: "عدم پاسخ اکستنشن در زمان مقرر",
    });
  });
});
