const path = require("path");
const crypto = require("crypto");
const WebSocket = require("ws");

require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });

const BACKEND_WS_URL = process.env.BACKEND_WS_URL || "ws://localhost:8081";
const EXT_ID = process.env.EXT_ID || "ext-simulator-001";
const HMAC_MASTER_KEY = process.env.HMAC_MASTER_KEY;
const ITERATIONS =
  Number.parseInt(process.env.PRICE_ACK_ITERATIONS, 10) || 30;
const INTERVAL_MS =
  Number.parseInt(process.env.PRICE_ACK_INTERVAL_MS, 10) || 100;
const ACK_TIMEOUT_MS =
  Number.parseInt(process.env.PRICE_ACK_TIMEOUT_MS, 10) || 5000;
const CONNECT_TIMEOUT_MS =
  Number.parseInt(process.env.PRICE_ACK_CONNECT_TIMEOUT_MS, 10) || 10000;
const PAYLOAD_MODE = process.env.PRICE_ACK_PAYLOAD_MODE || "compact"; // compact | full
const SOURCE_COUNT = Math.min(
  5,
  Math.max(1, Number.parseInt(process.env.PRICE_ACK_SOURCE_COUNT, 10) || 1)
);

const BUY_PRODUCTS = [
  "buy_farda",
  "buy_full",
  "buy_half",
  "buy_now",
  "buy_oldfull",
  "buy_oldhalf",
  "buy_oldquarter",
  "buy_pasfarda",
  "buy_quarter",
];

const SELL_PRODUCTS = [
  "sell_farda",
  "sell_full",
  "sell_half",
  "sell_now",
  "sell_oldfull",
  "sell_oldhalf",
  "sell_oldquarter",
  "sell_pasfarda",
  "sell_quarter",
];

if (!HMAC_MASTER_KEY) {
  console.error("Missing HMAC_MASTER_KEY in environment.");
  process.exit(1);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const buildSourcePrices = (value) =>
  Array.from({ length: SOURCE_COUNT }).reduce((acc, _, index) => {
    acc[`site${index + 1}`] = value;
    return acc;
  }, {});

const buildPayloadPrices = (buy, sell, iteration) => {
  if (PAYLOAD_MODE !== "full") {
    return {
      buy_full: buildSourcePrices(buy),
      sell_full: buildSourcePrices(sell),
    };
  }

  const payload = {};
  BUY_PRODUCTS.forEach((productType, index) => {
    payload[productType] = buildSourcePrices(buy + index * 10 + iteration);
  });
  SELL_PRODUCTS.forEach((productType, index) => {
    payload[productType] = buildSourcePrices(sell + index * 10 + iteration);
  });

  payload.buy_full = buildSourcePrices(buy);
  payload.sell_full = buildSourcePrices(sell);
  return payload;
};

const createHandshake = () => {
  const nonce = crypto.randomUUID();
  const timestamp = Date.now();
  const payload = `${EXT_ID}|${nonce}|${timestamp}`;
  const signature = crypto
    .createHmac("sha256", HMAC_MASTER_KEY)
    .update(payload)
    .digest("hex");

  return { nonce, timestamp, signature };
};

const toStats = (values) => {
  if (!values.length) {
    return {
      count: 0,
      avg: 0,
      min: 0,
      max: 0,
      p95: 0,
    };
  }

  const sorted = [...values].sort((a, b) => a - b);
  const sum = values.reduce((acc, value) => acc + value, 0);
  const p95Index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(sorted.length * 0.95) - 1)
  );

  return {
    count: values.length,
    avg: Number((sum / values.length).toFixed(2)),
    min: sorted[0],
    max: sorted[sorted.length - 1],
    p95: sorted[p95Index],
  };
};

const run = async () => {
  console.log("WS ACK benchmark starting...");
  console.log(
    `Config: mode=${PAYLOAD_MODE} sources=${SOURCE_COUNT} iterations=${ITERATIONS} interval=${INTERVAL_MS}ms ackTimeout=${ACK_TIMEOUT_MS}ms`
  );

  const handshake = createHandshake();
  const wsUrl = `${BACKEND_WS_URL}/ws/prices?extId=${EXT_ID}&nonce=${handshake.nonce}&timestamp=${handshake.timestamp}&signature=${handshake.signature}`;
  const ws = new WebSocket(wsUrl);
  const pending = new Map();

  let lastAckSeq = null;
  let ackSeqGapCount = 0;

  const releasePendingWithError = (error) => {
    pending.forEach((entry) => {
      clearTimeout(entry.timer);
      entry.reject(error);
    });
    pending.clear();
  };

  ws.on("message", (raw) => {
    let message;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (message.type !== "price_update_ack") return;

    const messageId = message.messageId;
    if (!messageId || !pending.has(messageId)) return;

    const seq = Number(message.seq ?? message.ackSeq);
    if (Number.isFinite(seq) && seq > 0) {
      if (lastAckSeq !== null && seq > lastAckSeq + 1) {
        ackSeqGapCount += 1;
      }
      if (lastAckSeq === null || seq > lastAckSeq) {
        lastAckSeq = seq;
      }
    }

    const entry = pending.get(messageId);
    pending.delete(messageId);
    clearTimeout(entry.timer);
    entry.resolve({
      ack: message,
      roundTripMs: Date.now() - entry.sentAt,
    });
  });

  ws.on("close", (code, reasonBuffer) => {
    const reason =
      typeof reasonBuffer === "string"
        ? reasonBuffer
        : reasonBuffer?.toString?.() || "";
    if (pending.size > 0) {
      releasePendingWithError(
        new Error(`WebSocket closed before ACKs (code=${code} reason=${reason})`)
      );
    }
  });

  ws.on("error", (error) => {
    if (pending.size > 0) {
      releasePendingWithError(error);
    }
  });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new Error(
          `WebSocket connect timeout after ${CONNECT_TIMEOUT_MS}ms (${wsUrl})`
        )
      );
    }, CONNECT_TIMEOUT_MS);

    ws.once("unexpected-response", (_req, res) => {
      clearTimeout(timer);
      reject(
        new Error(
          `WebSocket unexpected response: status=${res?.statusCode} message=${res?.statusMessage || ""}`
        )
      );
    });

    ws.once("open", resolve);
    ws.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    ws.once("open", () => {
      clearTimeout(timer);
      resolve();
    });
  });

  console.log(`Connected to ${wsUrl}`);

  const baseBuy = 35000000;
  const baseSell = 35200000;
  const roundTripSamples = [];
  const backendDurationSamples = [];
  let failures = 0;

  for (let i = 0; i < ITERATIONS; i += 1) {
    const buy = baseBuy + i * 100;
    const sell = baseSell + i * 100;
    const messageId = `ack-bench-${Date.now()}-${i + 1}`;
    const sentAt = Date.now();

    const ackPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(messageId);
        reject(new Error(`ACK timeout after ${ACK_TIMEOUT_MS}ms`));
      }, ACK_TIMEOUT_MS);

      pending.set(messageId, { sentAt, timer, resolve, reject });
    });

    ws.send(
      JSON.stringify({
        type: "price_update",
        messageId,
        timestamp: sentAt,
        prices: buildPayloadPrices(buy, sell, i),
      })
    );

    try {
      const result = await ackPromise;
      if (!result.ack?.success) {
        throw new Error(result.ack?.error || "ACK reported failure");
      }

      const backendDuration = Number(result.ack.durationMs) || 0;
      roundTripSamples.push(result.roundTripMs);
      backendDurationSamples.push(backendDuration);
      console.log(
        `ACK ${i + 1}/${ITERATIONS} seq=${result.ack.seq} e2e=${result.roundTripMs}ms backend=${backendDuration}ms`
      );
    } catch (error) {
      failures += 1;
      console.error(`ACK ${i + 1}/${ITERATIONS} failed: ${error.message}`);
    }

    await sleep(INTERVAL_MS);
  }

  ws.close();

  const roundTripStats = toStats(roundTripSamples);
  const backendStats = toStats(backendDurationSamples);

  console.log(
    `Done. acks=${roundTripStats.count}/${ITERATIONS} failures=${failures} ackSeqGaps=${ackSeqGapCount}`
  );
  console.log(
    `RoundTrip(ms): avg=${roundTripStats.avg} min=${roundTripStats.min} p95=${roundTripStats.p95} max=${roundTripStats.max}`
  );
  console.log(
    `BackendHandle(ms): avg=${backendStats.avg} min=${backendStats.min} p95=${backendStats.p95} max=${backendStats.max}`
  );

  if (failures > 0) {
    process.exit(1);
  }
};

run().catch((error) => {
  const safeErrorMessage =
    error?.message ||
    error?.stack ||
    (typeof error === "string" ? error : JSON.stringify(error));
  console.error("Benchmark failed:", safeErrorMessage);
  if (error?.stack) {
    console.error("Benchmark stack:", error.stack);
  }
  process.exit(1);
});
