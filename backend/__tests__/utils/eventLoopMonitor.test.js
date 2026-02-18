const mockHistogram = {
  enable: jest.fn(),
  disable: jest.fn(),
  reset: jest.fn(),
  percentile: jest.fn(() => 80_000_000), // 80ms in ns
  mean: 50_000_000, // 50ms
  max: 130_000_000, // 130ms
  min: 2_000_000, // 2ms
  stddev: 10_000_000, // 10ms
};

jest.mock("perf_hooks", () => ({
  monitorEventLoopDelay: jest.fn(() => mockHistogram),
}));

jest.mock("../../src/utils/logger", () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  logError: jest.fn(),
}));

jest.mock("../../src/utils/observability", () => ({
  observe: jest.fn(),
}));

describe("utils/eventLoopMonitor", () => {
  const originalEnv = process.env;

  const loadFreshModule = () => {
    jest.resetModules();
    const logger = require("../../src/utils/logger");
    const observability = require("../../src/utils/observability");
    const eventLoopMonitor = require("../../src/utils/eventLoopMonitor");
    return { logger, observability, eventLoopMonitor };
  };

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      EVENT_LOOP_MONITOR_ENABLED: "true",
      EVENT_LOOP_MONITOR_INTERVAL_MS: "10000",
      EVENT_LOOP_MONITOR_RESOLUTION_MS: "20",
      EVENT_LOOP_LAG_WARN_MS: "120",
    };
    jest.clearAllMocks();
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("samples lag metrics and emits warn when threshold is exceeded", () => {
    const { logger, observability, eventLoopMonitor } = loadFreshModule();

    eventLoopMonitor.start();
    eventLoopMonitor.sample();
    const snapshot = eventLoopMonitor.getSnapshot();

    expect(snapshot.running).toBe(true);
    expect(snapshot.lastSample).toEqual(
      expect.objectContaining({
        maxMs: 130,
        p99Ms: 80,
        meanMs: 50,
      })
    );
    expect(observability.observe).toHaveBeenCalledWith(
      "runtime.event_loop_lag_max_ms",
      130
    );
    expect(logger.warn).toHaveBeenCalledWith(
      "event_loop_lag_warn",
      expect.objectContaining({ maxMs: 130 })
    );
    expect(mockHistogram.reset).toHaveBeenCalledTimes(1);

    eventLoopMonitor.stop();
    expect(eventLoopMonitor.getSnapshot().running).toBe(false);
  });
});
