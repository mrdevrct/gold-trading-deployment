"use strict";

const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const BACKEND_BASE_URL =
  process.env.BACKEND_BASE_URL || "http://127.0.0.1:8090/api";
const E2E_REDIS_HOST = process.env.E2E_REDIS_HOST || "127.0.0.1";
const E2E_REDIS_PORT = process.env.E2E_REDIS_PORT || "6380";
const OBS_LOG_FILE = process.env.OBS_LOG_FILE || "/tmp/backend-e2e.log";

const SOAK_DURATION_SECONDS = Number.parseInt(
  process.env.SOAK_DURATION_SECONDS || "",
  10
);
const SOAK_DURATION_MIN = Number.parseFloat(
  process.env.SOAK_DURATION_MINUTES || "15"
);

const durationMs = Number.isFinite(SOAK_DURATION_SECONDS)
  ? SOAK_DURATION_SECONDS * 1000
  : Math.max(1, SOAK_DURATION_MIN) * 60 * 1000;

const runStep = (label, command, args, extraEnv = {}) => {
  const started = Date.now();
  console.log(`\n[soak] ${label} - starting`);
  const result = spawnSync(command, args, {
    stdio: "inherit",
    env: {
      ...process.env,
      BACKEND_BASE_URL,
      E2E_REDIS_HOST,
      E2E_REDIS_PORT,
      ...extraEnv,
    },
  });
  const duration = Date.now() - started;

  if (result.status !== 0) {
    throw new Error(
      `[soak] ${label} failed with exit code ${result.status} after ${duration}ms`
    );
  }

  console.log(`[soak] ${label} - done in ${duration}ms`);
  return duration;
};

const resolveObsLogFile = () => {
  if (fs.existsSync(OBS_LOG_FILE)) return OBS_LOG_FILE;
  const fallback = path.resolve(
    __dirname,
    "..",
    "storage",
    "logs",
    "backend.log"
  );
  if (fs.existsSync(fallback)) return fallback;
  return OBS_LOG_FILE;
};

const run = async () => {
  const startedAt = Date.now();
  const deadline = startedAt + durationMs;
  let cycle = 0;
  let totalSteps = 0;

  console.log("Soak stability test starting...");
  console.log(
    `Config: baseUrl=${BACKEND_BASE_URL} redis=${E2E_REDIS_HOST}:${E2E_REDIS_PORT} durationMs=${durationMs}`
  );

  while (Date.now() < deadline) {
    cycle += 1;
    console.log(`\n========== Soak cycle #${cycle} ==========\n`);

    runStep("E2E NAT/Burst Auth", "npm", ["run", "test:e2e:nat-burst-auth"], {
      E2E_MAX_PROBE_REQUESTS: process.env.E2E_MAX_PROBE_REQUESTS || "80",
    });
    totalSteps += 1;

    runStep("E2E Orders Burst", "npm", ["run", "test:e2e:orders-burst"], {
      E2E_ORDER_BURST_COUNT: process.env.E2E_ORDER_BURST_COUNT || "12",
      E2E_OTP_CODE: process.env.E2E_OTP_CODE || "111111",
    });
    totalSteps += 1;

    runStep("WS ACK Benchmark", "npm", ["run", "test:ws-ack-benchmark"], {
      BACKEND_WS_URL:
        process.env.BACKEND_WS_URL ||
        BACKEND_BASE_URL.replace(/^http/, "ws").replace(/\/api$/, ""),
      HMAC_MASTER_KEY:
        process.env.HMAC_MASTER_KEY || "ci-hmac-master-key",
      PRICE_ACK_PAYLOAD_MODE: process.env.PRICE_ACK_PAYLOAD_MODE || "compact",
      PRICE_ACK_SOURCE_COUNT: process.env.PRICE_ACK_SOURCE_COUNT || "3",
      PRICE_ACK_ITERATIONS: process.env.PRICE_ACK_ITERATIONS || "120",
      PRICE_ACK_INTERVAL_MS: process.env.PRICE_ACK_INTERVAL_MS || "25",
      PRICE_ACK_TIMEOUT_MS: process.env.PRICE_ACK_TIMEOUT_MS || "8000",
      EXT_ID: process.env.EXT_ID || "ext-simulator-001",
    });
    totalSteps += 1;
  }

  runStep("Observability Gate", "npm", ["run", "test:observability:gate"], {
    OBS_LOG_FILE: resolveObsLogFile(),
    OBS_GATE_FAIL_ON_VIOLATION: process.env.OBS_GATE_FAIL_ON_VIOLATION || "true",
  });
  totalSteps += 1;

  console.log("\nSoak stability test passed.");
  console.log(
    JSON.stringify(
      {
        cycles: cycle,
        totalSteps,
        durationMs: Date.now() - startedAt,
        baseUrl: BACKEND_BASE_URL,
      },
      null,
      2
    )
  );
};

run().catch((error) => {
  console.error("Soak stability test failed:");
  console.error(error.message || error);
  process.exit(1);
});
