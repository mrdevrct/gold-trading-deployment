const path = require("path");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const WebSocket = require("ws");

require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });

const BACKEND_WS_URL = process.env.BACKEND_WS_URL || "ws://localhost:8081";
const BACKEND_HTTP_URL = process.env.BACKEND_HTTP_URL || "http://localhost:8081/api";
const EXT_ID = process.env.EXT_ID || "ext-simulator-001";
const HMAC_MASTER_KEY = process.env.HMAC_MASTER_KEY;
const BACKEND_AUTH_TOKEN = process.env.BACKEND_AUTH_TOKEN || null;
const JWT_SECRET = process.env.JWT_SECRET || null;
const TEST_USER_ID = Number.parseInt(process.env.PRICE_TEST_USER_ID, 10) || 1;
const TEST_USER_ROLE = process.env.PRICE_TEST_USER_ROLE || "user";
const INTERVAL_MS = Number.parseInt(process.env.PRICE_UPDATE_INTERVAL, 10) || 200;
const ITERATIONS =
  Number.parseInt(process.env.PRICE_UPDATE_ITERATIONS, 10) || 10;
const TIMEOUT_MS =
  Number.parseInt(process.env.PRICE_UPDATE_TIMEOUT_MS, 10) || 1500;
const PAYLOAD_MODE = process.env.PRICE_UPDATE_PAYLOAD_MODE || "compact"; // compact | full
const SOURCE_COUNT = Math.min(
  5,
  Math.max(1, Number.parseInt(process.env.PRICE_UPDATE_SOURCE_COUNT, 10) || 1)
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

const getAuthToken = () => {
  if (BACKEND_AUTH_TOKEN) return BACKEND_AUTH_TOKEN;
  if (!JWT_SECRET) return null;

  return jwt.sign(
    {
      id: TEST_USER_ID,
      username: `rapid-test-${TEST_USER_ID}`,
      email: `rapid-test-${TEST_USER_ID}@local.test`,
      role: TEST_USER_ROLE,
      vip_tier: 0,
    },
    JWT_SECRET,
    { expiresIn: "15m", algorithm: "HS256" }
  );
};

const authToken = getAuthToken();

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

  // Keep tracked products exact for waitForUpdate checks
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

const getPriceSnapshot = async () => {
  const headers = authToken
    ? {
        Authorization: `Bearer ${authToken}`,
      }
    : undefined;

  const res = await fetch(`${BACKEND_HTTP_URL}/prices`, { headers });
  if (!res.ok) {
    const suffix =
      res.status === 401
        ? " (set BACKEND_AUTH_TOKEN or JWT_SECRET for authenticated /prices access)"
        : "";
    throw new Error(`HTTP ${res.status}${suffix}`);
  }
  const payload = await res.json();
  return payload?.data || [];
};

const getFullPrices = (items) => {
  const entry = items.find((item) => item.key === "full");
  return {
    buy: entry?.buy?.value,
    sell: entry?.sell?.value,
  };
};

const waitForUpdate = async (expectedBuy, expectedSell) => {
  const started = Date.now();
  while (Date.now() - started < TIMEOUT_MS) {
    const data = await getPriceSnapshot();
    const { buy, sell } = getFullPrices(data);
    if (buy === expectedBuy && sell === expectedSell) {
      return Date.now() - started;
    }
    await sleep(100);
  }
  return null;
};

const run = async () => {
  console.log("Rapid price update test starting...");
  console.log(
    `Config: mode=${PAYLOAD_MODE} sources=${SOURCE_COUNT} iterations=${ITERATIONS} interval=${INTERVAL_MS}ms timeout=${TIMEOUT_MS}ms`
  );
  if (authToken) {
    console.log("Using authenticated price snapshot requests.");
  } else {
    console.warn(
      "No auth token available. If /prices is protected, set BACKEND_AUTH_TOKEN or JWT_SECRET."
    );
  }

  const handshake = createHandshake();
  const wsUrl = `${BACKEND_WS_URL}/ws/prices?extId=${EXT_ID}&nonce=${handshake.nonce}&timestamp=${handshake.timestamp}&signature=${handshake.signature}`;
  const ws = new WebSocket(wsUrl);

  await new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });

  console.log(`Connected to ${wsUrl}`);

  const baseBuy = 35000000;
  const baseSell = 35200000;
  const latencies = [];
  let failures = 0;

  for (let i = 0; i < ITERATIONS; i += 1) {
    const buy = baseBuy + i * 100;
    const sell = baseSell + i * 100;
    const timestamp = Date.now();

    ws.send(
      JSON.stringify({
        type: "price_update",
        timestamp,
        prices: buildPayloadPrices(buy, sell, i),
      })
    );

    const latency = await waitForUpdate(buy, sell);
    if (latency === null) {
      failures += 1;
      console.error(`Update ${i + 1} not observed within ${TIMEOUT_MS}ms`);
    } else {
      latencies.push(latency);
      console.log(
        `Update ${i + 1}/${ITERATIONS} applied in ${latency}ms (buy=${buy}, sell=${sell})`
      );
    }

    await sleep(INTERVAL_MS);
  }

  ws.close();

  if (!latencies.length) {
    console.error("No updates observed.");
    process.exit(1);
  }

  const avg =
    latencies.reduce((sum, value) => sum + value, 0) / latencies.length;
  const max = Math.max(...latencies);

  console.log(
    `Done. Observed ${latencies.length}/${ITERATIONS} updates. avg=${Math.round(
      avg
    )}ms max=${max}ms failures=${failures}`
  );

  if (failures > 0) {
    process.exit(1);
  }
};

run().catch((error) => {
  console.error("Test failed:", error.message);
  process.exit(1);
});
