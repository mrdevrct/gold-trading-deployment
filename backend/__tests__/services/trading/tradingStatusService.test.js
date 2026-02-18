jest.mock("../../../src/utils/logger", () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
}));

jest.mock("../../../src/models", () => ({
  SystemSetting: {
    get: jest.fn(),
    set: jest.fn(),
  },
}));

jest.mock("../../../src/config/redis", () => ({
  REDIS_KEYS: {
    TRADING_STATUS: "trading:status",
  },
  redisOps: {
    get: jest.fn(),
    setex: jest.fn(),
  },
}));

jest.mock("../../../src/services/websocket/notificationSocket", () => ({
  notifyGlobalTradingStatus: jest.fn(),
}));

const { SystemSetting } = require("../../../src/models");
const { redisOps } = require("../../../src/config/redis");
const notificationSocket = require("../../../src/services/websocket/notificationSocket");
const tradingStatusService = require("../../../src/services/trading/tradingStatusService");

describe("services/trading/tradingStatusService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("getStatus returns cached status when available", async () => {
    redisOps.get.mockResolvedValue({ trading_open: false, reason: "maintenance" });

    const result = await tradingStatusService.getStatus();

    expect(SystemSetting.get).not.toHaveBeenCalled();
    expect(result).toEqual(
      expect.objectContaining({
        isOpen: false,
        trading_open: false,
        tradingOpen: false,
        reason: "maintenance",
      })
    );
  });

  it("getStatus loads from DB and caches normalized result when cache is empty", async () => {
    redisOps.get.mockResolvedValue(null);
    SystemSetting.get.mockResolvedValue({ tradingOpen: true, reason: null });

    const result = await tradingStatusService.getStatus();

    expect(SystemSetting.get).toHaveBeenCalledWith("trading_status");
    expect(redisOps.setex).toHaveBeenCalledWith(
      "trading:status",
      300,
      expect.objectContaining({ isOpen: true })
    );
    expect(result.isOpen).toBe(true);
  });

  it("getStatus falls back to default status on unexpected errors", async () => {
    redisOps.get.mockRejectedValue(new Error("redis down"));

    const result = await tradingStatusService.getStatus();

    expect(result).toEqual(
      expect.objectContaining({
        isOpen: true,
        reason: null,
      })
    );
  });

  it("setStatus closes trading and sets nextOpenAt for tomorrow 09:00 when missing", async () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-02-10T12:00:00.000Z"));
    try {
      SystemSetting.set.mockResolvedValue(true);
      redisOps.setex.mockResolvedValue(true);
      notificationSocket.notifyGlobalTradingStatus.mockResolvedValue(true);

      const result = await tradingStatusService.setStatus({
        isOpen: false,
        reason: "manual close",
      });

      expect(SystemSetting.set).toHaveBeenCalledWith(
        "trading_status",
        expect.objectContaining({
          isOpen: false,
          reason: "manual close",
        }),
        "json",
        "Global trading status"
      );
      expect(notificationSocket.notifyGlobalTradingStatus).toHaveBeenCalledWith(result);
      expect(result.nextOpenAt).not.toBeNull();
      expect(new Date(result.nextOpenAt).getHours()).toBe(9);
    } finally {
      jest.useRealTimers();
    }
  });

  it("normalizeStatus supports alternative boolean key names", () => {
    const fromSnake = tradingStatusService.normalizeStatus({ trading_open: false });
    const fromCamel = tradingStatusService.normalizeStatus({ tradingOpen: false });

    expect(fromSnake.isOpen).toBe(false);
    expect(fromCamel.isOpen).toBe(false);
  });
});
