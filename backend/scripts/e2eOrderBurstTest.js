"use strict";

const Redis = require("ioredis");

const BASE_URL = process.env.BACKEND_BASE_URL || "http://localhost:8080/api";
const SHARED_IP = process.env.E2E_SHARED_IP || "10.10.10.20";
const REDIS_HOST =
  process.env.E2E_REDIS_HOST || process.env.REDIS_HOST || "127.0.0.1";
const REDIS_PORT = Number.parseInt(
  process.env.E2E_REDIS_PORT || process.env.REDIS_PORT || "6379",
  10
);
const BURST_COUNT = Number.parseInt(process.env.E2E_ORDER_BURST_COUNT || "12", 10);
const PRODUCT_TYPE = process.env.E2E_ORDER_PRODUCT || "buy_full";
const PRICE_VALUE = Number.parseInt(process.env.E2E_ORDER_PRICE_VALUE || "1000000", 10);
const OTP_DEFAULT_CODE = process.env.E2E_OTP_CODE || process.env.OTP_DEFAULT_CODE || "111111";

function nowTag() {
  return Date.now().toString().slice(-8);
}

function randomPhone(seed) {
  const suffix = String(seed).padStart(8, "0").slice(-8);
  return `091${suffix}`;
}

function assertOrThrow(condition, message, context = {}) {
  if (!condition) {
    const details = Object.keys(context).length
      ? `\nContext: ${JSON.stringify(context, null, 2)}`
      : "";
    throw new Error(`${message}${details}`);
  }
}

async function waitForReferenceRelease(redis, paymentReference, timeoutMs = 2000) {
  const key = `payment:ref:${paymentReference}`;
  const started = Date.now();

  while (Date.now() - started <= timeoutMs) {
    const value = await redis.get(key);
    if (!value) {
      return { released: true, value: null };
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  const finalValue = await redis.get(key);
  return { released: !finalValue, value: finalValue };
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function apiRequest(path, { method = "GET", body, headers = {} } = {}) {
  const url = `${BASE_URL}${path}`;
  const finalHeaders = {
    "content-type": "application/json",
    "x-forwarded-for": SHARED_IP,
    ...headers,
  };

  const response = await fetch(url, {
    method,
    headers: finalHeaders,
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch (_error) {
    json = { raw: text };
  }

  return {
    status: response.status,
    json,
    headers: response.headers,
  };
}

async function ensureHealth() {
  const res = await apiRequest("/health");
  assertOrThrow(res.status === 200, "Backend health check failed", {
    baseUrl: BASE_URL,
    status: res.status,
    body: res.json,
  });
}

async function seedPrice(redis) {
  const entry = JSON.stringify({
    source: "site1",
    value: PRICE_VALUE,
    timestamp: new Date().toISOString(),
    updatedAt: Date.now(),
  });

  await redis.setex(`price:product:${PRODUCT_TYPE}`, 300, entry);
  await redis.sadd("price:products", PRODUCT_TYPE);
  await redis.setex(
    "trading:status",
    300,
    JSON.stringify({
      isOpen: true,
      trading_open: true,
      tradingOpen: true,
      changedAt: new Date().toISOString(),
      nextOpenAt: null,
      reason: null,
    })
  );
}

async function registerAndLogin() {
  const tag = nowTag();
  const user = {
    username: `e2eord${tag}`,
    password: "Password123",
    full_name: "E2E Order User",
    phone: randomPhone(Number(tag) + 3000),
  };

  const registerRes = await apiRequest("/auth/register", {
    method: "POST",
    body: user,
  });
  assertOrThrow(
    registerRes.status === 200 || registerRes.status === 201,
    "Register failed",
    { status: registerRes.status, body: registerRes.json }
  );

  const loginRes = await apiRequest("/auth/login", {
    method: "POST",
    body: {
      username: user.username,
      password: user.password,
    },
  });
  assertOrThrow(loginRes.status === 200, "Login (OTP challenge) failed", {
    status: loginRes.status,
    body: loginRes.json,
  });

  const verifyRes = await apiRequest("/auth/verify-otp", {
    method: "POST",
    body: {
      phone: user.phone,
      code: OTP_DEFAULT_CODE,
      purpose: "login",
    },
  });
  assertOrThrow(verifyRes.status === 200, "OTP verification failed", {
    status: verifyRes.status,
    body: verifyRes.json,
    hint: "Ensure OTP_ALLOW_DEFAULT_CODE=true and OTP_DEFAULT_CODE matches",
  });

  const accessToken = verifyRes.json?.data?.accessToken;
  const csrfToken =
    verifyRes.json?.data?.csrfToken || verifyRes.headers.get("x-csrf-token");

  assertOrThrow(accessToken, "Missing access token after verify-otp");
  assertOrThrow(csrfToken, "Missing CSRF token after verify-otp");

  return { user, accessToken, csrfToken };
}

async function createOrder({ accessToken, csrfToken, amount, paymentReference }) {
  return apiRequest("/orders", {
    method: "POST",
    headers: {
      authorization: `Bearer ${accessToken}`,
      "x-csrf-token": csrfToken,
    },
    body: {
      product_type: PRODUCT_TYPE,
      amount,
      price_snapshot: PRICE_VALUE,
      payment_reference: paymentReference,
      website: "e2e-orders",
    },
  });
}

async function run() {
  console.log("E2E Order burst test starting...");
  console.log(
    `Config: baseUrl=${BASE_URL} redis=${REDIS_HOST}:${REDIS_PORT} burst=${BURST_COUNT} product=${PRODUCT_TYPE} price=${PRICE_VALUE}`
  );

  const redis = new Redis({
    host: REDIS_HOST,
    port: REDIS_PORT,
    maxRetriesPerRequest: 1,
    enableReadyCheck: true,
  });

  try {
    await ensureHealth();
    await seedPrice(redis);
    const { accessToken, csrfToken } = await registerAndLogin();

    // Phase 1: rollback-safety for payment reference lock release
    // invalid by business limit (amount high => transaction limit fail) but syntactically valid.
    const sharedRef = `E2E-REF-${nowTag()}`;
    const invalidRes = await createOrder({
      accessToken,
      csrfToken,
      amount: 100,
      paymentReference: sharedRef,
    });
    assertOrThrow(
      invalidRes.status === 400,
      "Expected business validation failure for oversized amount",
      { status: invalidRes.status, body: invalidRes.json }
    );

    const releaseCheck = await waitForReferenceRelease(redis, sharedRef);
    assertOrThrow(
      releaseCheck.released,
      "Payment reference lock was not released after failed order validation",
      { paymentReference: sharedRef, lockValue: releaseCheck.value }
    );

    // Phase 2: lock contention under burst concurrency (wave-based for stability)
    const counts = {};
    let hasSuccess = false;
    let hasLockContention = false;
    const maxWaves = 5;

    for (let wave = 1; wave <= maxWaves; wave += 1) {
      const burstRequests = Array.from({ length: BURST_COUNT }).map((_, idx) =>
        createOrder({
          accessToken,
          csrfToken,
          amount: 1,
          paymentReference: `E2E-BURST-${nowTag()}-${wave}-${idx}`,
        })
      );
      const burstResults = await Promise.all(burstRequests);

      burstResults.forEach((item) => {
        const key = String(item.status);
        counts[key] = (counts[key] || 0) + 1;
      });

      if ((counts["201"] || 0) >= 1) hasSuccess = true;
      if ((counts["409"] || 0) >= 1) hasLockContention = true;

      if (hasSuccess && hasLockContention) {
        break;
      }

      await sleep(250);
    }

    assertOrThrow(hasSuccess, "Expected at least one successful order in burst", {
      counts,
      maxWaves,
    });
    assertOrThrow(
      hasLockContention,
      "Expected lock contention (409) under concurrent burst",
      { counts, maxWaves }
    );

    console.log("E2E Order burst test passed.");
    console.log(
      JSON.stringify(
        {
          baseUrl: BASE_URL,
          productType: PRODUCT_TYPE,
          priceValue: PRICE_VALUE,
          burstCount: BURST_COUNT,
          rollbackCheck: {
            invalidStatus: invalidRes.status,
            lockReleased: releaseCheck.released,
          },
          burstStatusCounts: counts,
        },
        null,
        2
      )
    );
  } finally {
    redis.disconnect();
  }
}

run().catch((error) => {
  console.error("E2E Order burst test failed:");
  console.error(error.message || error);
  process.exit(1);
});
