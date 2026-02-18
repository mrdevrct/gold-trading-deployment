const logger = require("./logger");

const parseNumberEnv = (name, fallback) => {
  const parsed = Number.parseFloat(process.env[name]);
  return Number.isFinite(parsed) ? parsed : fallback;
};

class Observability {
  constructor() {
    this.enabled = process.env.OBSERVABILITY_ENABLED !== "false";
    this.flushIntervalMs = Number.parseInt(
      process.env.OBSERVABILITY_FLUSH_MS,
      10
    ) || 60_000;
    this.counters = new Map();
    this.histograms = new Map();
    this.lastFlushSnapshot = null;
    this.thresholds = {
      handleUpdateAvgMsWarn: parseNumberEnv("OBS_ALERT_HANDLE_UPDATE_MS_AVG", 800),
      handleUpdateMaxMsWarn: parseNumberEnv("OBS_ALERT_HANDLE_UPDATE_MS_MAX", 2000),
      wsDisconnectsWarn: parseNumberEnv("OBS_ALERT_WS_DISCONNECTS", 5),
      getPricesPerMinWarn: parseNumberEnv("OBS_ALERT_GET_PRICES_PER_MIN", 120),
      batchSizeWarn: parseNumberEnv("OBS_ALERT_BATCH_SIZE", 30),
      stageFetchStateMaxMsWarn: parseNumberEnv(
        "OBS_ALERT_STAGE_FETCH_STATE_MS_MAX",
        120
      ),
      stageCacheMaxMsWarn: parseNumberEnv("OBS_ALERT_STAGE_CACHE_MS_MAX", 120),
      stageNotifyQueueMaxMsWarn: parseNumberEnv(
        "OBS_ALERT_STAGE_NOTIFY_QUEUE_MS_MAX",
        120
      ),
      stageExtensionActivityMaxMsWarn: parseNumberEnv(
        "OBS_ALERT_STAGE_EXTENSION_ACTIVITY_MS_MAX",
        150
      ),
      eventLoopLagMaxMsWarn: parseNumberEnv(
        "OBS_ALERT_EVENT_LOOP_LAG_MAX_MS",
        120
      ),
    };

    if (this.enabled && process.env.NODE_ENV !== "test") {
      this.timer = setInterval(() => this.flush(), this.flushIntervalMs);
      this.timer.unref?.();
    }
  }

  count(name, value = 1) {
    if (!this.enabled) return;
    this.counters.set(name, (this.counters.get(name) || 0) + value);
  }

  observe(name, value) {
    if (!this.enabled || !Number.isFinite(value)) return;
    const current = this.histograms.get(name) || {
      count: 0,
      sum: 0,
      min: Number.POSITIVE_INFINITY,
      max: Number.NEGATIVE_INFINITY,
    };
    current.count += 1;
    current.sum += value;
    current.min = Math.min(current.min, value);
    current.max = Math.max(current.max, value);
    this.histograms.set(name, current);
  }

  formatHistograms(sourceMap = this.histograms) {
    return Object.fromEntries(
      Array.from(sourceMap.entries()).map(([name, metric]) => [
        name,
        {
          count: metric.count,
          avg: Number((metric.sum / metric.count).toFixed(2)),
          min: Number(metric.min.toFixed(2)),
          max: Number(metric.max.toFixed(2)),
        },
      ])
    );
  }

  evaluateAlerts(snapshot) {
    const alerts = [];
    const counters = snapshot.counters || {};
    const histograms = snapshot.histograms || {};
    const handleMetric = histograms["ws.price.handle_update_ms"];
    const batchMetric = histograms["ws.price.batch_size"];
    const stageFetchStateMetric = histograms["ws.price.stage.fetch_state_ms"];
    const stageCacheMetric = histograms["ws.price.stage.cache_ms"];
    const stageNotifyQueueMetric = histograms["ws.price.stage.notify_queue_ms"];
    const stageExtensionActivityMetric =
      histograms["ws.price.stage.extension_activity_ms"];
    const eventLoopLagMaxMetric = histograms["runtime.event_loop_lag_max_ms"];

    if (handleMetric?.avg >= this.thresholds.handleUpdateAvgMsWarn) {
      alerts.push({
        key: "ws.price.handle_update_ms.avg",
        severity: "warn",
        value: handleMetric.avg,
        threshold: this.thresholds.handleUpdateAvgMsWarn,
        message: "Average price update duration is above threshold",
      });
    }

    if (handleMetric?.max >= this.thresholds.handleUpdateMaxMsWarn) {
      alerts.push({
        key: "ws.price.handle_update_ms.max",
        severity: "warn",
        value: handleMetric.max,
        threshold: this.thresholds.handleUpdateMaxMsWarn,
        message: "Max price update duration is above threshold",
      });
    }

    const wsDisconnects =
      (counters["ws.price.disconnects"] || 0) +
      (counters["ws.notification.disconnects"] || 0);
    if (wsDisconnects >= this.thresholds.wsDisconnectsWarn) {
      alerts.push({
        key: "ws.disconnects",
        severity: "warn",
        value: wsDisconnects,
        threshold: this.thresholds.wsDisconnectsWarn,
        message: "WebSocket disconnect count is above threshold",
      });
    }

    const getPricesCount = counters["http.get_prices.requests"] || 0;
    const getPricesPerMin = Number(
      ((getPricesCount * 60_000) / this.flushIntervalMs).toFixed(2)
    );
    if (getPricesPerMin >= this.thresholds.getPricesPerMinWarn) {
      alerts.push({
        key: "http.get_prices.requests_per_min",
        severity: "warn",
        value: getPricesPerMin,
        threshold: this.thresholds.getPricesPerMinWarn,
        message: "GET /prices request rate is above threshold",
      });
    }

    if (batchMetric?.max >= this.thresholds.batchSizeWarn) {
      alerts.push({
        key: "ws.price.batch_size.max",
        severity: "warn",
        value: batchMetric.max,
        threshold: this.thresholds.batchSizeWarn,
        message: "WS price batch size is above threshold",
      });
    }

    if (
      stageFetchStateMetric?.max >= this.thresholds.stageFetchStateMaxMsWarn
    ) {
      alerts.push({
        key: "ws.price.stage.fetch_state_ms.max",
        severity: "warn",
        value: stageFetchStateMetric.max,
        threshold: this.thresholds.stageFetchStateMaxMsWarn,
        message: "Price stage fetch_state max duration is above threshold",
      });
    }

    if (stageCacheMetric?.max >= this.thresholds.stageCacheMaxMsWarn) {
      alerts.push({
        key: "ws.price.stage.cache_ms.max",
        severity: "warn",
        value: stageCacheMetric.max,
        threshold: this.thresholds.stageCacheMaxMsWarn,
        message: "Price stage cache max duration is above threshold",
      });
    }

    if (
      stageNotifyQueueMetric?.max >= this.thresholds.stageNotifyQueueMaxMsWarn
    ) {
      alerts.push({
        key: "ws.price.stage.notify_queue_ms.max",
        severity: "warn",
        value: stageNotifyQueueMetric.max,
        threshold: this.thresholds.stageNotifyQueueMaxMsWarn,
        message: "Price stage notify_queue max duration is above threshold",
      });
    }

    if (
      stageExtensionActivityMetric?.max >=
      this.thresholds.stageExtensionActivityMaxMsWarn
    ) {
      alerts.push({
        key: "ws.price.stage.extension_activity_ms.max",
        severity: "warn",
        value: stageExtensionActivityMetric.max,
        threshold: this.thresholds.stageExtensionActivityMaxMsWarn,
        message:
          "Price stage extension_activity max duration is above threshold",
      });
    }

    if (eventLoopLagMaxMetric?.max >= this.thresholds.eventLoopLagMaxMsWarn) {
      alerts.push({
        key: "runtime.event_loop_lag_max_ms.max",
        severity: "warn",
        value: eventLoopLagMaxMetric.max,
        threshold: this.thresholds.eventLoopLagMaxMsWarn,
        message: "Runtime event loop lag max duration is above threshold",
      });
    }

    return alerts;
  }

  getSnapshot() {
    return {
      enabled: this.enabled,
      flushIntervalMs: this.flushIntervalMs,
      thresholds: this.thresholds,
      lastFlush: this.lastFlushSnapshot,
      current: {
        ts: new Date().toISOString(),
        counters: Object.fromEntries(this.counters.entries()),
        histograms: this.formatHistograms(),
      },
    };
  }

  flush() {
    if (!this.enabled) return;

    if (this.counters.size === 0 && this.histograms.size === 0) {
      return;
    }

    const counters = Object.fromEntries(this.counters.entries());
    const histograms = this.formatHistograms();
    const snapshot = {
      ts: new Date().toISOString(),
      flushIntervalMs: this.flushIntervalMs,
      counters,
      histograms,
    };
    const alerts = this.evaluateAlerts(snapshot);
    snapshot.alerts = alerts;

    logger.info("observability_metrics", snapshot);
    if (alerts.length > 0) {
      logger.warn("observability_alert", {
        ts: snapshot.ts,
        alerts,
      });
    }

    this.lastFlushSnapshot = snapshot;
    this.counters.clear();
    this.histograms.clear();
  }
}

module.exports = new Observability();
