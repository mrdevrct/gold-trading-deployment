"use strict";

const Redis = require("ioredis");

const BASE_URL = process.env.BACKEND_BASE_URL || "http://localhost:8080/api";
const SHARED_IP = process.env.E2E_SHARED_IP || "10.10.10.10";
const MAX_PROBE_REQUESTS_ENV = Number.parseInt(
  process.env.E2E_MAX_PROBE_REQUESTS || "",
  10
);
const REDIS_HOST =
  process.env.E2E_REDIS_HOST || process.env.REDIS_HOST || "127.0.0.1";
const REDIS_PORT = Number.parseInt(
  process.env.E2E_REDIS_PORT || process.env.REDIS_PORT || "6379",
  10
);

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

async function registerUser(user) {
  const res = await apiRequest("/auth/register", {
    method: "POST",
    body: user,
  });

  assertOrThrow(
    res.status === 200 || res.status === 201,
    "Register failed in e2e test",
    { user: user.username, status: res.status, body: res.json }
  );
}

async function loginWithPassword(username, password) {
  return apiRequest("/auth/login", {
    method: "POST",
    body: { username, password },
  });
}

async function run() {
  console.log("E2E NAT/Burst auth test starting...");
  console.log(
    `Config: baseUrl=${BASE_URL} sharedIp=${SHARED_IP} maxProbe=${Number.isFinite(MAX_PROBE_REQUESTS_ENV) ? MAX_PROBE_REQUESTS_ENV : "auto"} redis=${REDIS_HOST}:${REDIS_PORT}`
  );

  const redis = new Redis({
    host: REDIS_HOST,
    port: REDIS_PORT,
    maxRetriesPerRequest: 1,
    enableReadyCheck: true,
  });

  try {
    await ensureHealth();

    // 1) Invalid payload must not consume login/otp route-level counters.
    const loginRateKey = `rate:login:${SHARED_IP}`;
    const otpRateKey = "rate:otp:0912";
    const loginBefore = await redis.get(loginRateKey);
    const otpBefore = await redis.get(otpRateKey);

    const invalidLogin = await apiRequest("/auth/login", {
      method: "POST",
      body: { password: "Password123" },
    });
    assertOrThrow(
      invalidLogin.status === 400,
      "Invalid login payload should return 400",
      { status: invalidLogin.status, body: invalidLogin.json }
    );
    const loginAfter = await redis.get(loginRateKey);
    assertOrThrow(
      loginAfter === loginBefore,
      "Invalid login payload should not consume login limiter counter",
      { loginRateKey, before: loginBefore, after: loginAfter }
    );

    const invalidPhoneLogin = await apiRequest("/auth/login-phone", {
      method: "POST",
      body: { phone: "0912" },
    });
    assertOrThrow(
      invalidPhoneLogin.status === 400,
      "Invalid phone-login payload should return 400",
      { status: invalidPhoneLogin.status, body: invalidPhoneLogin.json }
    );
    const otpAfter = await redis.get(otpRateKey);
    assertOrThrow(
      otpAfter === otpBefore,
      "Invalid phone-login payload should not consume otp limiter counter",
      { otpRateKey, before: otpBefore, after: otpAfter }
    );

    // 2) Register two users behind same IP.
    const tag = nowTag();
    const userA = {
      username: `e2e_a_${tag}`,
      password: "Password123",
      full_name: "E2E User A",
      phone: randomPhone(Number(tag) + 1000),
    };
    const userB = {
      username: `e2e_b_${tag}`,
      password: "Password123",
      full_name: "E2E User B",
      phone: randomPhone(Number(tag) + 2000),
    };

    await registerUser(userA);
    await registerUser(userB);

    // 3) Baseline: both users can request login OTP from same IP.
    const aBaseline = await loginWithPassword(userA.username, userA.password);
    assertOrThrow(aBaseline.status === 200, "User A baseline login failed", {
      status: aBaseline.status,
      body: aBaseline.json,
    });

    const bBaseline = await loginWithPassword(userB.username, userB.password);
    assertOrThrow(bBaseline.status === 200, "User B baseline login failed", {
      status: bBaseline.status,
      body: bBaseline.json,
    });

    // 4) Burst wrong-password on user A until blocked.
    let userABlockedAfter = null;
    let observedLimit = aBaseline.headers.get("x-ratelimit-limit");
    const observedLimitNumber = Number.parseInt(observedLimit || "", 10);
    const autoProbeMax = Number.isFinite(observedLimitNumber)
      ? Math.min(observedLimitNumber + 10, 6000)
      : 2500;
    const maxProbe = Number.isFinite(MAX_PROBE_REQUESTS_ENV)
      ? MAX_PROBE_REQUESTS_ENV
      : autoProbeMax;

    for (let i = 1; i <= maxProbe; i += 1) {
      const res = await loginWithPassword(userA.username, "WrongPass123");
      if (!observedLimit) observedLimit = res.headers.get("x-ratelimit-limit");

      if (res.status === 429) {
        userABlockedAfter = i;
        break;
      }

      assertOrThrow(res.status === 401, "Unexpected status during user A burst", {
        attempt: i,
        status: res.status,
        body: res.json,
      });
    }

    assertOrThrow(
      userABlockedAfter !== null,
      "User A was not blocked within probe window; check RATE_LIMIT settings",
      { maxProbe, observedLimit }
    );

    // 5) User B must still bypass user A limiter.
    // Use wrong password to avoid OTP min-interval interaction and isolate login limiter behavior.
    const bAfterBurst = await loginWithPassword(userB.username, "WrongPass123");
    assertOrThrow(
      bAfterBurst.status !== 429,
      "False-ban detected: user B got rate-limited due to user A burst",
      { status: bAfterBurst.status, body: bAfterBurst.json }
    );
    assertOrThrow(
      bAfterBurst.status === 401,
      "User B should not be blocked by user A limiter (expected credential failure only)",
      { status: bAfterBurst.status, body: bAfterBurst.json }
    );

    console.log("E2E NAT/Burst auth test passed.");
    console.log(
      JSON.stringify(
        {
          baseUrl: BASE_URL,
          sharedIp: SHARED_IP,
          redisHost: REDIS_HOST,
          redisPort: REDIS_PORT,
          loginRateKey,
          otpRateKey,
          maxProbe,
          userABlockedAfter,
          observedLimit,
          userBStatusAfterBurst: bAfterBurst.status,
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
  console.error("E2E NAT/Burst auth test failed:");
  console.error(error.message || error);
  process.exit(1);
});
