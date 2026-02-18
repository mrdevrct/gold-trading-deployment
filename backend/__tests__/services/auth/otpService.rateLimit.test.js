jest.mock("../../../src/utils/logger", () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  logError: jest.fn(),
  logSecurity: jest.fn(),
}));

jest.mock("../../../src/config/constants", () => ({
  TIMEOUTS: {
    OTP_TTL: 300,
  },
}));

jest.mock("../../../src/config/security", () => ({
  SECURITY_CONFIG: {
    OTP: {
      CODE_LENGTH: 6,
      MAX_ATTEMPTS: 5,
      MAX_RESENDS: 3,
      RESEND_COOLDOWN_SECONDS: 60,
      DEFAULT_CODE: null,
      ALLOW_DEFAULT_CODE: false,
      SECURITY_ENABLED: true,
      MIN_INTERVAL_SECONDS: 120,
    },
  },
}));

jest.mock("../../../src/config/sms", () => ({
  SMS_CONFIG: {
    ENABLED: false,
  },
}));

jest.mock("../../../src/services/notifications/smsService", () => ({
  sendPatternMessage: jest.fn(),
}));

jest.mock("../../../src/models/OTPCode", () => ({
  sync: jest.fn().mockResolvedValue(true),
  create: jest.fn().mockResolvedValue(true),
  findOne: jest.fn(),
  STATUSES: {
    SENT: "sent",
    VERIFIED: "verified",
    EXPIRED: "expired",
    FAILED: "failed",
  },
}));

jest.mock("../../../src/config/redis", () => ({
  redisOps: {
    get: jest.fn(),
    setex: jest.fn().mockResolvedValue(true),
    del: jest.fn().mockResolvedValue(true),
  },
  REDIS_KEYS: {
    OTP: (phone, purpose = "login") => `otp:${purpose}:${phone}`,
    OTP_LAST_SENT: (phone, purpose = "global") =>
      `otp:last:${phone}:${purpose}`,
  },
}));

const { redisOps } = require("../../../src/config/redis");
const otpServiceModule = require("../../../src/services/auth/otpService");
const otpService = otpServiceModule;

describe("services/auth/otpService rate-limit isolation by purpose", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(otpService, "dispatchOTP").mockResolvedValue(true);
    jest.spyOn(otpService, "persistOTPRecord").mockResolvedValue(true);
  });

  afterEach(() => {
    otpService.dispatchOTP.mockRestore();
    otpService.persistOTPRecord.mockRestore();
  });

  it("does not block login OTP right after register OTP for the same phone", async () => {
    const store = new Map();
    redisOps.get.mockImplementation(async (key) => store.get(key) || null);
    redisOps.setex.mockImplementation(async (key, _ttl, value) => {
      store.set(key, value);
      return true;
    });

    await expect(
      otpService.sendOTP("09120000000", "register", { userId: 10 })
    ).resolves.toEqual(expect.objectContaining({ code: expect.any(String) }));

    await expect(
      otpService.sendOTP("09120000000", "login", { userId: 10 })
    ).resolves.toEqual(expect.objectContaining({ code: expect.any(String) }));
  });

  it("still enforces minimum interval for the same purpose", async () => {
    const now = Date.now();
    redisOps.get.mockImplementation(async (key) => {
      if (key === "otp:login:09123334444") return null;
      if (key === "otp:last:09123334444:login") return now;
      return null;
    });

    await expect(
      otpService.sendOTP("09123334444", "login", { userId: 20 })
    ).rejects.toMatchObject({ code: "OTP_TOO_FREQUENT" });
  });
});
