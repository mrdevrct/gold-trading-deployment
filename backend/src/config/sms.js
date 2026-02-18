const DEFAULT_LOGIN_ATTRIBUTE_MAP = {
  var: "username",
  var2: "login_time",
};

const trimString = (value) =>
  typeof value === "string" ? value.trim() : value || "";

const normalizeProvider = (value) => {
  const normalized = trimString(value).toLowerCase();

  if (normalized === "faraz") {
    return "ippanel";
  }

  if (normalized === "ippanel" || normalized === "iranpayamak") {
    return normalized;
  }

  return "iranpayamak";
};

const parseAttributeMap = (value) => {
  if (!value) {
    return DEFAULT_LOGIN_ATTRIBUTE_MAP;
  }

  const normalizedValue = value.trim();

  // Allow passing JSON object as string
  if (normalizedValue.startsWith("{")) {
    try {
      const parsed = JSON.parse(normalizedValue);
      if (parsed && typeof parsed === "object") {
        return parsed;
      }
    } catch {
      // Fall through to colon separated parser
    }
  }

  const map = normalizedValue.split(",").reduce((acc, pair) => {
    const [key, source] = pair.split(":").map((part) => part?.trim());
    if (key && source) {
      acc[key] = source;
    }
    return acc;
  }, {});

  return Object.keys(map).length ? map : DEFAULT_LOGIN_ATTRIBUTE_MAP;
};

const SMS_CONFIG = {
  ENABLED: process.env.SMS_ENABLED === "true",
  PROVIDER: normalizeProvider(process.env.SMS_PROVIDER),
  API_KEY: trimString(process.env.SMS_API_KEY),
  BASE_URL:
    trimString(process.env.SMS_BASE_URL) ||
    "https://api.iranpayamak.com/ws/v1/sms/pattern",
  DEFAULT_LINE_NUMBER: trimString(process.env.SMS_LINE_NUMBER),
  NUMBER_FORMAT: trimString(process.env.SMS_NUMBER_FORMAT) || "english",
  RECIPIENT_FORMAT:
    trimString(process.env.SMS_RECIPIENT_FORMAT) ||
    (normalizeProvider(process.env.SMS_PROVIDER) === "ippanel"
      ? "e164"
      : "local"),
  LOGIN_PATTERN_CODE: trimString(process.env.SMS_LOGIN_PATTERN_CODE),
  OTP_PATTERN_CODE: trimString(process.env.SMS_OTP_PATTERN_CODE),
  OTP_PARAM_KEY: trimString(process.env.SMS_OTP_PARAM_KEY) || "code",
  OTP_PURPOSE_PARAM_KEY: trimString(process.env.SMS_OTP_PURPOSE_PARAM_KEY),
  LOGIN_ATTRIBUTE_MAP: parseAttributeMap(
    trimString(process.env.SMS_LOGIN_ATTRIBUTE_MAP)
  ),
  TIMEZONE: trimString(process.env.SMS_TIMEZONE) || "Asia/Tehran",
  REQUEST_TIMEOUT: Number(process.env.SMS_REQUEST_TIMEOUT || 8000),
};

module.exports = { SMS_CONFIG, DEFAULT_LOGIN_ATTRIBUTE_MAP };
