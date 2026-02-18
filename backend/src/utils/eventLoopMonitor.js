const { monitorEventLoopDelay } = require("perf_hooks");
const logger = require("./logger");
const observability = require("./observability");

const toMs = (nsValue) => Number((nsValue / 1e6).toFixed(2));

class EventLoopMonitor {
  constructor() {
    this.enabled = process.env.EVENT_LOOP_MONITOR_ENABLED !== "false";
    this.sampleIntervalMs =
      Number.parseInt(process.env.EVENT_LOOP_MONITOR_INTERVAL_MS, 10) || 10_000;
    this.warnThresholdMs =
      Number.parseFloat(process.env.EVENT_LOOP_LAG_WARN_MS) || 120;
    this.resolutionMs =
      Number.parseInt(process.env.EVENT_LOOP_MONITOR_RESOLUTION_MS, 10) || 20;

    this.histogram = null;
    this.timer = null;
    this.lastSample = null;
  }

  start() {
    if (!this.enabled || this.timer) return;

    this.histogram = monitorEventLoopDelay({ resolution: this.resolutionMs });
    this.histogram.enable();

    this.timer = setInterval(() => this.sample(), this.sampleIntervalMs);
    this.timer.unref?.();
    logger.info("✅ Event loop monitor started", {
      sampleIntervalMs: this.sampleIntervalMs,
      warnThresholdMs: this.warnThresholdMs,
      resolutionMs: this.resolutionMs,
    });
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.histogram) {
      this.histogram.disable();
      this.histogram = null;
    }
    logger.info("✅ Event loop monitor stopped");
  }

  sample() {
    if (!this.histogram) return;

    const snapshot = {
      ts: new Date().toISOString(),
      meanMs: toMs(this.histogram.mean || 0),
      p99Ms: toMs(this.histogram.percentile(99) || 0),
      maxMs: toMs(this.histogram.max || 0),
      minMs: toMs(this.histogram.min || 0),
      stddevMs: toMs(this.histogram.stddev || 0),
      thresholdMs: this.warnThresholdMs,
      sampleIntervalMs: this.sampleIntervalMs,
    };

    this.lastSample = snapshot;
    observability.observe("runtime.event_loop_lag_mean_ms", snapshot.meanMs);
    observability.observe("runtime.event_loop_lag_p99_ms", snapshot.p99Ms);
    observability.observe("runtime.event_loop_lag_max_ms", snapshot.maxMs);

    if (snapshot.maxMs >= this.warnThresholdMs) {
      logger.warn("event_loop_lag_warn", snapshot);
    }

    this.histogram.reset();
  }

  getSnapshot() {
    return {
      enabled: this.enabled,
      running: Boolean(this.timer),
      sampleIntervalMs: this.sampleIntervalMs,
      warnThresholdMs: this.warnThresholdMs,
      resolutionMs: this.resolutionMs,
      lastSample: this.lastSample,
    };
  }
}

module.exports = new EventLoopMonitor();
