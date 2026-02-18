jest.mock("../../../src/utils/logger", () => ({
  info: jest.fn(),
  debug: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  logError: jest.fn(),
  logOrder: jest.fn(),
}));

jest.mock("../../../src/config/redis", () => ({
  redisClient: {
    scanStream: jest.fn(),
    mget: jest.fn(),
    llen: jest.fn(),
    lrange: jest.fn(),
  },
  redisOps: {
    lpush: jest.fn(),
    del: jest.fn(),
    brpop: jest.fn(),
  },
  REDIS_KEYS: {
    ORDER_QUEUE: "order:queue",
    ORDER_PROCESSING: (orderId) => `order:processing:${orderId}`,
  },
}));

jest.mock("../../../src/services/websocket/orderSocket", () => ({
  getAvailableExtension: jest.fn(),
  sendOrderExecution: jest.fn(),
}));

jest.mock("../../../src/services/order/orderProcessor", () => ({
  markOrderAsProcessing: jest.fn(),
  updateOrderStatus: jest.fn(),
}));

const { redisOps } = require("../../../src/config/redis");
const orderQueue = require("../../../src/services/order/orderQueue");

describe("services/order/orderQueue loop controls", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    jest.useFakeTimers();
    redisOps.brpop.mockResolvedValue(null);
    orderQueue.stopProcessing();
  });

  afterEach(() => {
    orderQueue.stopProcessing();
    jest.useRealTimers();
  });

  it("stops scheduling queue polling after stopProcessing", async () => {
    orderQueue.startProcessing();
    await jest.advanceTimersByTimeAsync(350);

    const callsBeforeStop = redisOps.brpop.mock.calls.length;
    expect(callsBeforeStop).toBeGreaterThan(0);
    expect(orderQueue.isProcessing).toBe(true);

    orderQueue.stopProcessing();
    expect(orderQueue.isProcessing).toBe(false);
    expect(orderQueue.expirationInterval).toBeNull();

    await jest.advanceTimersByTimeAsync(1000);
    expect(redisOps.brpop).toHaveBeenCalledTimes(callsBeforeStop);
  });

  it("does not create duplicate loops when startProcessing is called twice", async () => {
    const processQueueSpy = jest
      .spyOn(orderQueue, "processQueue")
      .mockResolvedValue(undefined);

    orderQueue.startProcessing();
    orderQueue.startProcessing();

    expect(processQueueSpy).toHaveBeenCalledTimes(1);

    processQueueSpy.mockRestore();
  });
});
