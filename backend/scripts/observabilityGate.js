"use strict";

const fs = require("fs");

const LOG_FILE = process.env.OBS_LOG_FILE || "/tmp/backend-e2e.log";
const FAIL_ON_VIOLATION = String(
  process.env.OBS_GATE_FAIL_ON_VIOLATION || "true"
).toLowerCase() !== "false";

const thresholds = {
  handleUpdateAvgMs: Number.parseFloat(
    process.env.OBS_GATE_HANDLE_UPDATE_AVG_MS || "800"
  ),
  handleUpdateMaxMs: Number.parseFloat(
    process.env.OBS_GATE_HANDLE_UPDATE_MAX_MS || "2000"
  ),
  wsDisconnects: Number.parseFloat(process.env.OBS_GATE_WS_DISCONNECTS || "5"),
  getPricesPerMin: Number.parseFloat(
    process.env.OBS_GATE_GET_PRICES_PER_MIN || "120"
  ),
  batchSizeMax: Number.parseFloat(process.env.OBS_GATE_BATCH_SIZE_MAX || "30"),
  stageFetchStateMaxMs: Number.parseFloat(
    process.env.OBS_GATE_STAGE_FETCH_STATE_MAX_MS || "120"
  ),
  stageCacheMaxMs: Number.parseFloat(
    process.env.OBS_GATE_STAGE_CACHE_MAX_MS || "120"
  ),
  stageNotifyQueueMaxMs: Number.parseFloat(
    process.env.OBS_GATE_STAGE_NOTIFY_QUEUE_MAX_MS || "120"
  ),
  stageExtensionActivityMaxMs: Number.parseFloat(
    process.env.OBS_GATE_STAGE_EXTENSION_ACTIVITY_MAX_MS || "150"
  ),
};

const stripAnsi = (value) =>
  String(value).replace(
    // eslint-disable-next-line no-control-regex
    /\u001b\[[0-9;]*m/g,
    ""
  );

function extractMetricsSnapshots(logText) {
  const lines = stripAnsi(logText).split("\n");
  const snapshots = [];

  for (const line of lines) {
    const marker = "observability_metrics ";
    const idx = line.indexOf(marker);
    if (idx < 0) continue;
    const jsonStart = line.indexOf("{", idx + marker.length);
    if (jsonStart < 0) continue;

    const raw = line.slice(jsonStart).trim();
    try {
      const parsed = JSON.parse(raw);
      snapshots.push(parsed);
    } catch (_error) {
      // Ignore malformed lines.
    }
  }

  return snapshots;
}

function asNumber(value, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

function maxMetric(snapshots, metricName, field) {
  let max = Number.NEGATIVE_INFINITY;
  let seen = false;
  for (const snapshot of snapshots) {
    const metric = snapshot?.histograms?.[metricName];
    if (!metric || !Number.isFinite(metric[field])) continue;
    seen = true;
    max = Math.max(max, metric[field]);
  }
  return seen ? max : null;
}

function maxCounterPerMinute(snapshots, counterName) {
  let max = Number.NEGATIVE_INFINITY;
  let seen = false;
  for (const snapshot of snapshots) {
    const count = snapshot?.counters?.[counterName];
    const interval = snapshot?.flushIntervalMs;
    if (!Number.isFinite(count) || !Number.isFinite(interval) || interval <= 0) {
      continue;
    }
    seen = true;
    const perMin = (count * 60000) / interval;
    max = Math.max(max, perMin);
  }
  return seen ? max : null;
}

function maxDisconnects(snapshots) {
  let max = Number.NEGATIVE_INFINITY;
  let seen = false;
  for (const snapshot of snapshots) {
    const wsPrice = asNumber(snapshot?.counters?.["ws.price.disconnects"], 0);
    const wsNotif = asNumber(
      snapshot?.counters?.["ws.notification.disconnects"],
      0
    );
    const value = wsPrice + wsNotif;
    if (!Number.isFinite(value)) continue;
    seen = true;
    max = Math.max(max, value);
  }
  return seen ? max : null;
}

function main() {
  if (!fs.existsSync(LOG_FILE)) {
    console.error(`Observability gate failed: log file not found: ${LOG_FILE}`);
    process.exit(1);
  }

  const content = fs.readFileSync(LOG_FILE, "utf8");
  const snapshots = extractMetricsSnapshots(content);
  if (snapshots.length === 0) {
    console.warn(
      `No observability snapshots found in ${LOG_FILE}. Skipping gate checks.`
    );
    process.exit(0);
  }

  const dashboard = {
    snapshots: snapshots.length,
    "ws.price.handle_update_ms.avg.max": maxMetric(
      snapshots,
      "ws.price.handle_update_ms",
      "avg"
    ),
    "ws.price.handle_update_ms.max.max": maxMetric(
      snapshots,
      "ws.price.handle_update_ms",
      "max"
    ),
    "ws.price.batch_size.max.max": maxMetric(
      snapshots,
      "ws.price.batch_size",
      "max"
    ),
    "ws.price.stage.fetch_state_ms.max.max": maxMetric(
      snapshots,
      "ws.price.stage.fetch_state_ms",
      "max"
    ),
    "ws.price.stage.cache_ms.max.max": maxMetric(
      snapshots,
      "ws.price.stage.cache_ms",
      "max"
    ),
    "ws.price.stage.notify_queue_ms.max.max": maxMetric(
      snapshots,
      "ws.price.stage.notify_queue_ms",
      "max"
    ),
    "ws.price.stage.extension_activity_ms.max.max": maxMetric(
      snapshots,
      "ws.price.stage.extension_activity_ms",
      "max"
    ),
    "ws.disconnects.max_per_flush": maxDisconnects(snapshots),
    "http.get_prices.requests.max_per_min": maxCounterPerMinute(
      snapshots,
      "http.get_prices.requests"
    ),
  };

  const violations = [];

  const check = (metricKey, value, threshold) => {
    if (!Number.isFinite(threshold) || value === null || !Number.isFinite(value)) {
      return;
    }
    if (value >= threshold) {
      violations.push({ metricKey, value, threshold });
    }
  };

  check(
    "ws.price.handle_update_ms.avg.max",
    dashboard["ws.price.handle_update_ms.avg.max"],
    thresholds.handleUpdateAvgMs
  );
  check(
    "ws.price.handle_update_ms.max.max",
    dashboard["ws.price.handle_update_ms.max.max"],
    thresholds.handleUpdateMaxMs
  );
  check(
    "ws.disconnects.max_per_flush",
    dashboard["ws.disconnects.max_per_flush"],
    thresholds.wsDisconnects
  );
  check(
    "http.get_prices.requests.max_per_min",
    dashboard["http.get_prices.requests.max_per_min"],
    thresholds.getPricesPerMin
  );
  check(
    "ws.price.batch_size.max.max",
    dashboard["ws.price.batch_size.max.max"],
    thresholds.batchSizeMax
  );
  check(
    "ws.price.stage.fetch_state_ms.max.max",
    dashboard["ws.price.stage.fetch_state_ms.max.max"],
    thresholds.stageFetchStateMaxMs
  );
  check(
    "ws.price.stage.cache_ms.max.max",
    dashboard["ws.price.stage.cache_ms.max.max"],
    thresholds.stageCacheMaxMs
  );
  check(
    "ws.price.stage.notify_queue_ms.max.max",
    dashboard["ws.price.stage.notify_queue_ms.max.max"],
    thresholds.stageNotifyQueueMaxMs
  );
  check(
    "ws.price.stage.extension_activity_ms.max.max",
    dashboard["ws.price.stage.extension_activity_ms.max.max"],
    thresholds.stageExtensionActivityMaxMs
  );

  console.log("Observability dashboard:");
  console.log(JSON.stringify(dashboard, null, 2));

  if (violations.length > 0) {
    console.log("Observability threshold violations:");
    console.log(JSON.stringify(violations, null, 2));
    if (FAIL_ON_VIOLATION) {
      process.exit(1);
    }
  }
}

main();
