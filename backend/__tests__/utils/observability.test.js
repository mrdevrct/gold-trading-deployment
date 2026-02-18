jest.mock("../../src/utils/logger", () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  logError: jest.fn(),
}));

describe("utils/observability", () => {
  const originalEnv = process.env;

  const loadFreshObservability = () => {
    jest.resetModules();
    const logger = require("../../src/utils/logger");
    const observability = require("../../src/utils/observability");
    return { observability, logger };
  };

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      NODE_ENV: "test",
      OBSERVABILITY_ENABLED: "true",
      OBSERVABILITY_FLUSH_MS: "60000",
      OBS_ALERT_HANDLE_UPDATE_MS_AVG: "800",
      OBS_ALERT_HANDLE_UPDATE_MS_MAX: "2000",
      OBS_ALERT_WS_DISCONNECTS: "5",
      OBS_ALERT_GET_PRICES_PER_MIN: "120",
      OBS_ALERT_BATCH_SIZE: "30",
      OBS_ALERT_STAGE_FETCH_STATE_MS_MAX: "120",
      OBS_ALERT_STAGE_CACHE_MS_MAX: "120",
      OBS_ALERT_STAGE_NOTIFY_QUEUE_MS_MAX: "120",
      OBS_ALERT_STAGE_EXTENSION_ACTIVITY_MS_MAX: "150",
      OBS_ALERT_EVENT_LOOP_LAG_MAX_MS: "120",
    };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("evaluates all configured alerts when thresholds are exceeded", () => {
    const { observability } = loadFreshObservability();

    const alerts = observability.evaluateAlerts({
      counters: {
        "ws.price.disconnects": 3,
        "ws.notification.disconnects": 3,
        "http.get_prices.requests": 130,
      },
      histograms: {
        "ws.price.handle_update_ms": { avg: 900, max: 2500 },
        "ws.price.batch_size": { avg: 20, max: 31 },
        "ws.price.stage.fetch_state_ms": { avg: 110, max: 121 },
        "ws.price.stage.cache_ms": { avg: 70, max: 122 },
        "ws.price.stage.notify_queue_ms": { avg: 80, max: 123 },
        "ws.price.stage.extension_activity_ms": { avg: 90, max: 151 },
        "runtime.event_loop_lag_max_ms": { avg: 100, max: 121 },
      },
    });

    const keys = alerts.map((item) => item.key);
    expect(keys).toEqual(
      expect.arrayContaining([
        "ws.price.handle_update_ms.avg",
        "ws.price.handle_update_ms.max",
        "ws.disconnects",
        "http.get_prices.requests_per_min",
        "ws.price.batch_size.max",
        "ws.price.stage.fetch_state_ms.max",
        "ws.price.stage.cache_ms.max",
        "ws.price.stage.notify_queue_ms.max",
        "ws.price.stage.extension_activity_ms.max",
        "runtime.event_loop_lag_max_ms.max",
      ])
    );
  });

  it("flushes metrics, stores last snapshot, and clears in-memory aggregates", () => {
    const { observability, logger } = loadFreshObservability();

    observability.count("http.get_prices.requests", 130);
    observability.count("ws.price.disconnects", 6);
    observability.observe("ws.price.handle_update_ms", 1000);
    observability.observe("ws.price.batch_size", 31);

    observability.flush();

    expect(logger.info).toHaveBeenCalledWith(
      "observability_metrics",
      expect.objectContaining({
        counters: expect.objectContaining({
          "http.get_prices.requests": 130,
        }),
        histograms: expect.objectContaining({
          "ws.price.handle_update_ms": expect.objectContaining({ count: 1 }),
        }),
        alerts: expect.any(Array),
      })
    );
    expect(logger.warn).toHaveBeenCalledWith(
      "observability_alert",
      expect.objectContaining({
        alerts: expect.any(Array),
      })
    );
    expect(observability.lastFlushSnapshot).not.toBeNull();
    expect(observability.counters.size).toBe(0);
    expect(observability.histograms.size).toBe(0);
  });

  it("exposes current counters/histograms in getSnapshot", () => {
    const { observability } = loadFreshObservability();

    observability.count("http.get_prices.requests", 2);
    observability.observe("ws.price.batch_size", 7);

    const snapshot = observability.getSnapshot();

    expect(snapshot.enabled).toBe(true);
    expect(snapshot.current.counters).toEqual(
      expect.objectContaining({
        "http.get_prices.requests": 2,
      })
    );
    expect(snapshot.current.histograms).toEqual(
      expect.objectContaining({
        "ws.price.batch_size": expect.objectContaining({
          count: 1,
          avg: 7,
          min: 7,
          max: 7,
        }),
      })
    );
  });
});
