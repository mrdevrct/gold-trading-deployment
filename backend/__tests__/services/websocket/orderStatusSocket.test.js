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
  verifySignature: jest.fn(),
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

jest.mock("../../../src/services/order/orderProcessor", () => ({
  updateOrderStatus: jest.fn(),
}));

const hmacService = require("../../../src/services/auth/hmacService");
const { WS_EVENTS } = require("../../../src/config/constants");
const orderProcessor = require("../../../src/services/order/orderProcessor");
const orderStatusSocket = require("../../../src/services/websocket/orderStatusSocket");

describe("services/websocket/orderStatusSocket", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    orderStatusSocket.connections.clear();
  });

  afterEach(() => {
    orderStatusSocket.connections.clear();
    orderStatusSocket.stopHeartbeat();
  });

  it("processes ORDER_STATUS_UPDATE with valid signature, updates order, and sends ack", async () => {
    const ws = { readyState: WebSocket.OPEN, send: jest.fn() };
    orderStatusSocket.connections.set("ext-1", ws);
    hmacService.verifySignature.mockReturnValue(true);
    orderProcessor.updateOrderStatus.mockResolvedValue(true);

    await orderStatusSocket.handleMessage(
      ws,
      "ext-1",
      JSON.stringify({
        type: WS_EVENTS.ORDER_STATUS_UPDATE,
        order_id: "ORD-100",
        status: "completed",
        message: "done",
        result: { ref: "abc" },
        signature: "sig-1",
      })
    );

    expect(hmacService.verifySignature).toHaveBeenCalledWith(
      "ORD-100|completed|done",
      "sig-1"
    );
    expect(orderProcessor.updateOrderStatus).toHaveBeenCalledWith("ORD-100", {
      status: "completed",
      message: "done",
      result: { ref: "abc" },
      updated_by_extension: "ext-1",
    });
    expect(ws.send).toHaveBeenCalledWith(
      JSON.stringify({
        type: "order_status_ack",
        order_id: "ORD-100",
        received: true,
      })
    );
  });

  it("ignores ORDER_STATUS_UPDATE when signature is invalid", async () => {
    const ws = { readyState: WebSocket.OPEN, send: jest.fn() };
    orderStatusSocket.connections.set("ext-2", ws);
    hmacService.verifySignature.mockReturnValue(false);

    await orderStatusSocket.handleMessage(
      ws,
      "ext-2",
      JSON.stringify({
        type: WS_EVENTS.ORDER_STATUS_UPDATE,
        order_id: "ORD-101",
        status: "failed",
        message: "bad",
        signature: "invalid-sig",
      })
    );

    expect(orderProcessor.updateOrderStatus).not.toHaveBeenCalled();
    expect(ws.send).not.toHaveBeenCalled();
  });

  it("ignores ORDER_STATUS_UPDATE when required fields are missing", async () => {
    const ws = { readyState: WebSocket.OPEN, send: jest.fn() };
    orderStatusSocket.connections.set("ext-3", ws);

    await orderStatusSocket.handleMessage(
      ws,
      "ext-3",
      JSON.stringify({
        type: WS_EVENTS.ORDER_STATUS_UPDATE,
        order_id: "",
        status: "",
      })
    );

    expect(orderProcessor.updateOrderStatus).not.toHaveBeenCalled();
    expect(ws.send).not.toHaveBeenCalled();
  });

  it("updates and acknowledges ORDER_STATUS_UPDATE when signature is absent", async () => {
    const ws = { readyState: WebSocket.OPEN, send: jest.fn() };
    orderStatusSocket.connections.set("ext-4", ws);
    orderProcessor.updateOrderStatus.mockResolvedValue(true);

    await orderStatusSocket.handleMessage(
      ws,
      "ext-4",
      JSON.stringify({
        type: WS_EVENTS.ORDER_STATUS_UPDATE,
        order_id: "ORD-102",
        status: "processing",
        message: "started",
      })
    );

    expect(hmacService.verifySignature).not.toHaveBeenCalled();
    expect(orderProcessor.updateOrderStatus).toHaveBeenCalledWith("ORD-102", {
      status: "processing",
      message: "started",
      result: undefined,
      updated_by_extension: "ext-4",
    });
    expect(ws.send).toHaveBeenCalledWith(
      JSON.stringify({
        type: "order_status_ack",
        order_id: "ORD-102",
        received: true,
      })
    );
  });
});
