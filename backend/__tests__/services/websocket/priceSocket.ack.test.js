const WebSocket = require("ws");

jest.mock("../../../src/utils/logger", () => ({
  info: jest.fn(),
  debug: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  logError: jest.fn(),
  logPrice: jest.fn(),
  logExtension: jest.fn(),
  logSecurity: jest.fn(),
}));

jest.mock("../../../src/services/auth/hmacService", () => ({
  verifySignature: jest.fn(),
  verifyExtensionHandshake: jest.fn(),
}));

jest.mock("../../../src/config/redis", () => ({
  redisOps: {
    get: jest.fn(),
    setex: jest.fn(),
    del: jest.fn(),
    lrem: jest.fn(),
    lpush: jest.fn(),
  },
  REDIS_KEYS: {
    EXTENSION_SESSION: (id) => `ext:session:${id}`,
    EXTENSION_ACTIVE: "ext:active",
  },
}));

jest.mock("../../../src/services/pricing/priceCache", () => ({
  setMultiplePrices: jest.fn(),
}));

jest.mock("../../../src/services/pricing/priceSelector", () => ({
  selectBestPrice: jest.fn(),
  areAllSourcesZero: jest.fn(),
}));

jest.mock("../../../src/services/websocket/notificationSocket", () => ({
  notifyPriceChange: jest.fn(),
}));

jest.mock("../../../src/services/pricing/tradingAvailabilityService", () => ({
  getFlagsMap: jest.fn(),
  computeAvailability: jest.fn(),
}));

jest.mock("../../../src/services/trading/tradingStatusService", () => ({
  getStatus: jest.fn(),
}));

jest.mock("../../../src/utils/observability", () => ({
  observe: jest.fn(),
  count: jest.fn(),
}));

const hmacService = require("../../../src/services/auth/hmacService");
const priceCache = require("../../../src/services/pricing/priceCache");
const priceSelector = require("../../../src/services/pricing/priceSelector");
const notificationSocket = require("../../../src/services/websocket/notificationSocket");
const tradingAvailabilityService = require("../../../src/services/pricing/tradingAvailabilityService");
const tradingStatusService = require("../../../src/services/trading/tradingStatusService");
const observability = require("../../../src/utils/observability");
const { redisOps } = require("../../../src/config/redis");
const { WS_EVENTS } = require("../../../src/config/constants");
const priceSocket = require("../../../src/services/websocket/priceSocket");

describe("services/websocket/priceSocket ack + seq", () => {
  let queueSpy;

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();

    priceSocket.connections.clear();
    priceSocket.ackSeq = 0;
    priceSocket.priceHistoryQueue = [];
    if (priceSocket.priceHistoryFlushTimer) {
      clearTimeout(priceSocket.priceHistoryFlushTimer);
      priceSocket.priceHistoryFlushTimer = null;
    }

    redisOps.get.mockResolvedValue(null);
    redisOps.setex.mockResolvedValue(true);
    redisOps.del.mockResolvedValue(true);
    redisOps.lrem.mockResolvedValue(1);
    redisOps.lpush.mockResolvedValue(1);

    tradingStatusService.getStatus.mockResolvedValue({ isOpen: true });
    tradingAvailabilityService.getFlagsMap.mockResolvedValue({});
    tradingAvailabilityService.computeAvailability.mockReturnValue({
      isAvailable: true,
      isEnabledByAdmin: true,
    });

    priceSelector.selectBestPrice.mockReturnValue({
      source: "site1",
      value: 45000000,
    });
    priceSelector.areAllSourcesZero.mockReturnValue(false);
    priceCache.setMultiplePrices.mockResolvedValue(true);

    queueSpy = jest
      .spyOn(priceSocket, "queuePriceHistory")
      .mockImplementation(() => {});
  });

  afterEach(() => {
    queueSpy?.mockRestore();
  });

  it("sends success ack with increasing seq/ackSeq for each processed message", async () => {
    const ws = { readyState: WebSocket.OPEN, send: jest.fn() };

    await priceSocket.handlePriceUpdate(ws, "ext-ack", {
      type: WS_EVENTS.PRICE_UPDATE,
      messageId: "m-1",
      timestamp: Date.now(),
      prices: {
        buy_full: { site1: 45000000, site2: 0 },
      },
    });

    await priceSocket.handlePriceUpdate(ws, "ext-ack", {
      type: WS_EVENTS.PRICE_UPDATE,
      messageId: "m-2",
      timestamp: Date.now() + 1,
      prices: {
        buy_full: { site1: 45000100, site2: 0 },
      },
    });

    expect(priceCache.setMultiplePrices).toHaveBeenCalledTimes(2);
    expect(notificationSocket.notifyPriceChange).toHaveBeenCalledTimes(2);
    expect(queueSpy).toHaveBeenCalledTimes(2);

    const firstAck = JSON.parse(ws.send.mock.calls[0][0]);
    const secondAck = JSON.parse(ws.send.mock.calls[1][0]);

    expect(firstAck).toEqual(
      expect.objectContaining({
        type: WS_EVENTS.PRICE_UPDATE_ACK,
        success: true,
        messageId: "m-1",
        seq: 1,
        ackSeq: 1,
        productsReceived: 1,
        productsProcessed: 1,
        tradingOpenGlobal: true,
      })
    );

    expect(secondAck).toEqual(
      expect.objectContaining({
        type: WS_EVENTS.PRICE_UPDATE_ACK,
        success: true,
        messageId: "m-2",
        seq: 2,
        ackSeq: 2,
      })
    );

    expect(observability.observe).toHaveBeenCalledWith(
      "ws.price.handle_update_ms",
      expect.any(Number)
    );
  });

  it("rejects invalid signatures with negative ack and no cache update", async () => {
    hmacService.verifySignature.mockReturnValue(false);
    const ws = { readyState: WebSocket.OPEN, send: jest.fn() };
    const timestamp = Date.now();
    const prices = { buy_full: { site1: 123 } };

    await priceSocket.handlePriceUpdate(ws, "ext-signature", {
      type: WS_EVENTS.PRICE_UPDATE,
      messageId: "sig-1",
      timestamp,
      signature: "bad",
      prices,
    });

    expect(hmacService.verifySignature).toHaveBeenCalledWith(
      `ext-signature|${timestamp}|${JSON.stringify(prices)}`,
      "bad"
    );
    expect(priceCache.setMultiplePrices).not.toHaveBeenCalled();
    expect(notificationSocket.notifyPriceChange).not.toHaveBeenCalled();

    const ack = JSON.parse(ws.send.mock.calls[0][0]);
    expect(ack).toEqual(
      expect.objectContaining({
        type: WS_EVENTS.PRICE_UPDATE_ACK,
        success: false,
        messageId: "sig-1",
        code: "INVALID_SIGNATURE",
        seq: 1,
      })
    );
  });

  it("returns INVALID_FORMAT ack when prices or timestamp are missing", async () => {
    const ws = { readyState: WebSocket.OPEN, send: jest.fn() };

    await priceSocket.handlePriceUpdate(ws, "ext-format", {
      type: WS_EVENTS.PRICE_UPDATE,
      messageId: "fmt-1",
    });

    const ack = JSON.parse(ws.send.mock.calls[0][0]);
    expect(ack).toEqual(
      expect.objectContaining({
        type: WS_EVENTS.PRICE_UPDATE_ACK,
        success: false,
        messageId: "fmt-1",
        code: "INVALID_FORMAT",
      })
    );
    expect(priceCache.setMultiplePrices).not.toHaveBeenCalled();
  });

  it("returns PROCESSING_ERROR ack on unexpected failures", async () => {
    tradingStatusService.getStatus.mockRejectedValue(new Error("status down"));
    const ws = { readyState: WebSocket.OPEN, send: jest.fn() };

    await priceSocket.handlePriceUpdate(ws, "ext-fail", {
      type: WS_EVENTS.PRICE_UPDATE,
      messageId: "err-1",
      timestamp: Date.now(),
      prices: { buy_full: { site1: 1 } },
    });

    const ack = JSON.parse(ws.send.mock.calls[0][0]);
    expect(ack).toEqual(
      expect.objectContaining({
        type: WS_EVENTS.PRICE_UPDATE_ACK,
        success: false,
        messageId: "err-1",
        code: "PROCESSING_ERROR",
        error: "status down",
      })
    );

    expect(observability.observe).toHaveBeenCalledWith(
      "ws.price.handle_update_ms",
      expect.any(Number)
    );
  });

  it("skips cache/notify when all source prices are zero", async () => {
    const ws = { readyState: WebSocket.OPEN, send: jest.fn() };
    priceSelector.selectBestPrice.mockReturnValue(null);
    priceSelector.areAllSourcesZero.mockReturnValue(true);

    await priceSocket.handlePriceUpdate(ws, "ext-zero", {
      type: WS_EVENTS.PRICE_UPDATE,
      messageId: "zero-1",
      timestamp: Date.now(),
      prices: {
        buy_full: { site1: 0, site2: 0 },
        sell_full: { site1: 0, site2: 0 },
      },
    });

    expect(priceCache.setMultiplePrices).not.toHaveBeenCalled();
    expect(notificationSocket.notifyPriceChange).not.toHaveBeenCalled();
    expect(queueSpy).not.toHaveBeenCalled();

    const ack = JSON.parse(ws.send.mock.calls[0][0]);
    expect(ack).toEqual(
      expect.objectContaining({
        type: WS_EVENTS.PRICE_UPDATE_ACK,
        success: true,
        messageId: "zero-1",
        productsReceived: 2,
        productsProcessed: 0,
      })
    );
  });
});
