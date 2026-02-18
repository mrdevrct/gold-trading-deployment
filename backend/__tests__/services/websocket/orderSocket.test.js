const WebSocket = require("ws");

jest.mock("../../../src/utils/logger", () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  logError: jest.fn(),
  logOrder: jest.fn(),
  logExtension: jest.fn(),
  logSecurity: jest.fn(),
}));

jest.mock("../../../src/services/auth/hmacService", () => ({
  generateSignature: jest.fn(),
  verifyExtensionHandshake: jest.fn(),
}));

jest.mock("../../../src/config/redis", () => ({
  redisOps: {
    get: jest.fn(),
    setex: jest.fn(),
    del: jest.fn(),
  },
  REDIS_KEYS: {
    EXTENSION_SESSION: (id) => `ext:session:${id}`,
  },
}));

const hmacService = require("../../../src/services/auth/hmacService");
const { WS_EVENTS, TIMEOUTS } = require("../../../src/config/constants");
const orderSocket = require("../../../src/services/websocket/orderSocket");

describe("services/websocket/orderSocket", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    orderSocket.connections.clear();
    orderSocket.stopHeartbeat();
  });

  afterEach(() => {
    orderSocket.connections.clear();
    orderSocket.stopHeartbeat();
    jest.useRealTimers();
  });

  it("sendOrderExecution returns false when extension is disconnected", async () => {
    const result = await orderSocket.sendOrderExecution("ext-404", {
      order_id: "ORD-1",
    });

    expect(result).toBe(false);
  });

  it("sendOrderExecution sends signed payload for connected extension", async () => {
    const ws = {
      readyState: WebSocket.OPEN,
      send: jest.fn(),
    };
    orderSocket.connections.set("ext-1", ws);
    hmacService.generateSignature.mockReturnValue("test-signature");

    const orderPayload = { order_id: "ORD-10", amount: 2 };
    const result = await orderSocket.sendOrderExecution("ext-1", orderPayload);

    expect(result).toBe(true);
    expect(hmacService.generateSignature).toHaveBeenCalledWith(
      JSON.stringify(orderPayload)
    );
    expect(ws.send).toHaveBeenCalledTimes(1);

    const sent = JSON.parse(ws.send.mock.calls[0][0]);
    expect(sent).toEqual(
      expect.objectContaining({
        type: WS_EVENTS.ORDER_EXECUTE,
        order: orderPayload,
        signature: "test-signature",
      })
    );
  });

  it("getAvailableExtension returns null when no active connections", async () => {
    const extension = await orderSocket.getAvailableExtension();
    expect(extension).toBeNull();
  });

  it("startHeartbeat terminates dead connections and pings alive ones", () => {
    jest.useFakeTimers();

    const deadWs = {
      isAlive: false,
      terminate: jest.fn(),
      ping: jest.fn(),
    };
    const aliveWs = {
      isAlive: true,
      terminate: jest.fn(),
      ping: jest.fn(),
    };

    orderSocket.connections.set("dead-ext", deadWs);
    orderSocket.connections.set("alive-ext", aliveWs);

    orderSocket.startHeartbeat();
    jest.advanceTimersByTime(TIMEOUTS.EXTENSION_HEARTBEAT * 1000 + 5);

    expect(deadWs.terminate).toHaveBeenCalledTimes(1);
    expect(aliveWs.ping).toHaveBeenCalledTimes(1);
    expect(aliveWs.isAlive).toBe(false);
  });
});
