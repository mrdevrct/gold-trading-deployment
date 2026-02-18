const fs = require("fs");
const path = require("path");
const { LogEventNames } = require("./logEventNames");

const LOG_LEVEL_ORDER = {
  error: 0,
  warn: 1,
  info: 2,
  debug: 3,
};

const readBoolEnv = (name, defaultValue) => {
  if (process.env[name] === undefined) return defaultValue;
  return process.env[name] === "true";
};

const LOG_LEVEL = (process.env.LOG_LEVEL || "info").toLowerCase();
const PRICE_LOGS_ENABLED = process.env.PRICE_LOGS_ENABLED === "true";
const SYSTEM_LOG_FILE_PATH =
  process.env.LOG_FILE_PATH ||
  path.resolve(__dirname, "../../storage/logs/backend.log");
const LOGS_DIR = path.dirname(SYSTEM_LOG_FILE_PATH);
const LOG_FILE_PATHS = {
  system: SYSTEM_LOG_FILE_PATH,
  history24h: path.join(LOGS_DIR, "history-24h.log"),
  orders: path.join(LOGS_DIR, "orders.log"),
  users: path.join(LOGS_DIR, "users.log"),
  security: path.join(LOGS_DIR, "security.log"),
};
const FILE_LOGS_ENABLED = readBoolEnv("FILE_LOGS_ENABLED", true);
const SHOW_STACK = process.env.NODE_ENV !== "production";
const HISTORY_RETENTION_HOURS = Number.parseInt(
  process.env.HISTORY_LOG_RETENTION_HOURS || "24",
  10
);
let lastHistoryPruneAt = 0;
const SERVICE_LEVEL_ENV = {
  app: process.env.LOG_LEVEL_APP,
  http: process.env.LOG_LEVEL_HTTP,
  websocket: process.env.LOG_LEVEL_WEBSOCKET,
  order: process.env.LOG_LEVEL_ORDER,
  order_queue: process.env.LOG_LEVEL_ORDER_QUEUE,
  pricing: process.env.LOG_LEVEL_PRICING,
  security: process.env.LOG_LEVEL_SECURITY,
  audit: process.env.LOG_LEVEL_AUDIT,
};

const CONTEXT_WHITELIST = new Set([
  "identifier_hash",
  "login_method",
  "attempt",
  "required_role",
  "required_roles",
  "required_permission",
  "policy_name",
  "rate_limit_key",
  "key_fingerprint",
  "bucket_type",
  "window_seconds",
  "limit",
  "current_count",
  "block_hash",
  "block_index",
  "tx_id",
  "payload_hash",
  "verification_error_codes",
  "node_id",
  "key_id",
  "key_version",
  "tx_count",
  "otp_channel",
  "otp_purpose",
  "destination_masked",
  "audit_id",
  "status",
  "event_name",
  "phase",
  "ext_id",
  "order_id",
  "product_type",
  "reason",
  "count",
  "products_count",
  "source",
]);

const REDACT_SUBSTRINGS = [
  "password",
  "secret",
  "token",
  "authorization",
  "api_key",
  "apikey",
  "private_key",
  "master_key",
  "jwt",
  "bearer",
];

const REDACT_EXACT = new Set([
  "password",
  "pass",
  "secret",
  "token",
  "access_token",
  "refresh_token",
  "authorization",
  "api_key",
  "apikey",
  "private_key",
  "master_key",
  "jwt",
  "bearer",
  "otp",
  "otp_code",
  "otpcode",
  "one_time_password",
  "one_time_code",
  "code",
  "rate_limit_key",
  "ratelimit",
  "throttle_key",
  "rl_key",
]);

const EXEMPT_KEYS = new Set(["status_code", "internal_error_code"]);

function ensureLogFile() {
  if (!FILE_LOGS_ENABLED) return;
  try {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
    Object.values(LOG_FILE_PATHS).forEach((filePath) => {
      if (!fs.existsSync(filePath)) {
        fs.writeFileSync(filePath, "", "utf8");
      }
    });
  } catch (_) {
    // Must not crash the app because of logging.
  }
}

function shouldRedactKey(key) {
  const normalized = String(key).toLowerCase();
  if (EXEMPT_KEYS.has(normalized)) return false;
  if (REDACT_EXACT.has(normalized)) return true;
  if (/(^|_)code$/.test(normalized)) return true;
  return REDACT_SUBSTRINGS.some((needle) => normalized.includes(needle));
}

function redact(value) {
  const seen = new WeakSet();

  const walk = (input) => {
    if (input === null || input === undefined) return input;
    if (typeof input === "string") {
      const trimmed = input.trim();
      const looksLikeBearer = /^bearer\s+/i.test(trimmed) || /^jwt\s+/i.test(trimmed);
      const looksLikeJwt = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(trimmed);
      return looksLikeBearer || looksLikeJwt ? "[REDACTED]" : input;
    }
    if (typeof input !== "object") return input;
    if (seen.has(input)) return "[REDACTED_CYCLE]";
    seen.add(input);

    if (Array.isArray(input)) return input.map((entry) => walk(entry));

    const output = {};
    Object.entries(input).forEach(([key, val]) => {
      if (shouldRedactKey(key)) {
        output[key] = "[REDACTED]";
        return;
      }
      output[key] = walk(val);
    });
    return output;
  };

  return walk(value);
}

function mergeMeta(args) {
  if (!args || args.length === 0) return {};
  return args.reduce((acc, item, index) => {
    if (item instanceof Error) {
      acc.error = item;
      return acc;
    }
    if (item && typeof item === "object") {
      return { ...acc, ...item };
    }
    acc[`arg${index}`] = String(item);
    return acc;
  }, {});
}

function toContext(meta) {
  const context = {};
  Object.entries(meta || {}).forEach(([key, value]) => {
    if (CONTEXT_WHITELIST.has(key)) {
      context[key] = value;
    }
  });
  return context;
}

function normalizeLevel(level) {
  const normalized = String(level || "").toLowerCase();
  return LOG_LEVEL_ORDER[normalized] !== undefined ? normalized : LOG_LEVEL;
}

function resolveServiceLevel(serviceName) {
  const key = String(serviceName || "app").toLowerCase();
  const explicit = SERVICE_LEVEL_ENV[key];
  return normalizeLevel(explicit || LOG_LEVEL);
}

function shouldLog(level, serviceName = "app") {
  const effectiveLevel = resolveServiceLevel(serviceName);
  return (
    LOG_LEVEL_ORDER[level] <=
    (LOG_LEVEL_ORDER[effectiveLevel] ?? LOG_LEVEL_ORDER.info)
  );
}

function toStructuredLog(level, event, meta) {
  const payload = {
    timestamp: new Date().toISOString(),
    level:
      level === "warn" ? "WARNING" : level === "error" ? "ERROR" : "INFO",
    service: meta.service || "app",
    event,
    request_id: meta.request_id ?? null,
    user_id: meta.user_id ?? null,
    session_id: meta.session_id ?? null,
    actor_role: meta.actor_role ?? null,
    ip: meta.ip ?? null,
    user_agent: meta.user_agent ?? null,
    route: meta.route ?? null,
    method: meta.method ?? null,
    status_code: meta.status_code ?? null,
    latency_ms: meta.latency_ms ?? null,
    outcome: meta.outcome || (level === "error" ? "error" : "success"),
    internal_error_code: meta.internal_error_code ?? null,
    error: null,
    security: meta.security ?? null,
    context: toContext(meta),
  };

  const err = meta.error instanceof Error ? meta.error : null;
  if (err || meta.error) {
    payload.error = {
      error_name: err?.name || meta.error?.error_name || null,
      error_message: err?.message || meta.error?.error_message || null,
      stack: SHOW_STACK ? err?.stack || meta.error?.stack || null : null,
      internal_error_code:
        meta.internal_error_code ?? meta.error?.internal_error_code ?? null,
    };
  }

  return redact(payload);
}

function shouldWriteUserLog(payload) {
  if (payload.user_id) return true;
  if (payload.service === "auth" || payload.service === "user") return true;
  return (
    payload.event === LogEventNames.AUTH_LOGIN_SUCCESS ||
    payload.event === LogEventNames.AUTH_LOGIN_FAILED ||
    payload.event === LogEventNames.AUTH_UNAUTHORIZED ||
    payload.event === LogEventNames.RBAC_DENIED ||
    payload.event === LogEventNames.RATE_LIMIT_TRIGGERED ||
    payload.event === LogEventNames.VALIDATION_FAILED
  );
}

function shouldWriteOrderLog(payload) {
  if (payload.event === LogEventNames.ORDER_EVENT) return true;
  return payload.service === "order" || payload.service === "order_queue";
}

function shouldWriteSecurityLog(payload) {
  if (payload.event === LogEventNames.SECURITY_EVENT) return true;
  if (payload.level === "ERROR") return true;
  return payload.service === "security";
}

function appendLine(filePath, line) {
  try {
    fs.appendFileSync(filePath, line, "utf8");
  } catch (_) {
    // Silent fail: logger must never kill request flow.
  }
}

function pruneHistoryLogIfNeeded() {
  const now = Date.now();
  if (now - lastHistoryPruneAt < 5 * 60 * 1000) return;
  lastHistoryPruneAt = now;

  try {
    const raw = fs.readFileSync(LOG_FILE_PATHS.history24h, "utf8");
    const cutoff = now - HISTORY_RETENTION_HOURS * 60 * 60 * 1000;

    const kept = raw
      .split("\n")
      .filter(Boolean)
      .filter((line) => {
        try {
          const parsed = JSON.parse(line);
          const ts = new Date(parsed.timestamp).getTime();
          if (Number.isNaN(ts)) return true;
          return ts >= cutoff;
        } catch (_) {
          return true;
        }
      })
      .join("\n");

    fs.writeFileSync(
      LOG_FILE_PATHS.history24h,
      kept.length > 0 ? `${kept}\n` : "",
      "utf8"
    );
  } catch (_) {
    // Keep normal logging flow unaffected.
  }
}

function write(level, event, ...args) {
  const meta = mergeMeta(args);
  const serviceName = meta.service || "app";
  if (!shouldLog(level, serviceName) || !FILE_LOGS_ENABLED) return;

  const payload = toStructuredLog(level, event, meta);
  const line = `${JSON.stringify(payload)}\n`;

  appendLine(LOG_FILE_PATHS.system, line);
  appendLine(LOG_FILE_PATHS.history24h, line);
  if (shouldWriteOrderLog(payload)) appendLine(LOG_FILE_PATHS.orders, line);
  if (shouldWriteUserLog(payload)) appendLine(LOG_FILE_PATHS.users, line);
  if (shouldWriteSecurityLog(payload)) appendLine(LOG_FILE_PATHS.security, line);

  pruneHistoryLogIfNeeded();
}

ensureLogFile();

const logger = {
  filePath: LOG_FILE_PATHS.system,
  filePaths: LOG_FILE_PATHS,

  error(message, ...args) {
    write("error", message, ...args);
  },

  warn(message, ...args) {
    write("warn", message, ...args);
  },

  info(message, ...args) {
    write("info", message, ...args);
  },

  debug(message, ...args) {
    write("debug", message, ...args);
  },

  logRequest(req, message = "Accepted") {
    const ip = req.ip || req.headers?.["x-forwarded-for"] || "unknown";
    write("info", LogEventNames.HTTP_REQUEST, {
      service: "http",
      outcome: "success",
      ip,
      route: req.originalUrl || req.url || null,
      method: req.method || null,
      phase: message,
    });
  },

  logResponse(req, res, message = "Closing") {
    const ip = req.ip || req.headers?.["x-forwarded-for"] || "unknown";
    write("info", LogEventNames.HTTP_REQUEST, {
      service: "http",
      outcome: "success",
      ip,
      route: req.originalUrl || req.url || null,
      method: req.method || null,
      status_code: res.statusCode ?? null,
      phase: message,
    });
  },

  logError(error, req = null, context = {}) {
    const errorLog = {
      error,
      ...context,
    };

    if (req) {
      errorLog.method = req.method;
      errorLog.route = req.url;
      errorLog.ip = req.ip;
      errorLog.user_id = req.user?.id;
    }

    write("error", LogEventNames.HTTP_REQUEST_ERROR, errorLog);
  },

  logWebSocket(event, data = {}) {
    write("info", LogEventNames.WS_EVENT, {
      service: "websocket",
      event_name: event,
      ...data,
    });
  },

  logExtension(extId, event, data = {}) {
    write("info", LogEventNames.EXTENSION_EVENT, {
      service: "websocket",
      ext_id: extId,
      event_name: event,
      ...data,
    });
  },

  logOrder(orderId, event, data = {}) {
    write("debug", LogEventNames.ORDER_EVENT, {
      service: "order",
      order_id: orderId,
      event_name: event,
      ...data,
    });
  },

  logPrice(productType, event, data = {}) {
    if (!PRICE_LOGS_ENABLED) return;
    write("debug", LogEventNames.PRICE_EVENT, {
      service: "pricing",
      product_type: productType,
      event_name: event,
      ...data,
    });
  },

  logSecurity(event, data = {}) {
    write("warn", LogEventNames.SECURITY_EVENT, {
      service: "security",
      event_name: event,
      security: data,
    });
  },

  audit(event, data = {}) {
    write("info", LogEventNames.AUDIT_EVENT, {
      ...data,
      service: "audit",
      event_name: event,
    });
  },
};

module.exports = logger;
