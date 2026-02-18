function parseAllowedOrigins(raw) {
  if (!raw) return [];

  let value = String(raw).trim();
  if (!value) return [];

  const startsWithDouble = value.startsWith('"') && value.endsWith('"');
  const startsWithSingle = value.startsWith("'") && value.endsWith("'");
  if (startsWithDouble || startsWithSingle) {
    value = value.slice(1, -1).trim();
  }
  if (!value || value === '""' || value === "''") return [];

  // Support JSON array: ["http://localhost:3000","https://example.com"]
  if (value.startsWith("[")) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // fall through to comma-separated parsing
    }
  }

  // Support comma-separated: http://localhost:3000,https://example.com
  return value.split(",");
}

function normalizeOrigin(origin) {
  return String(origin).trim().replace(/\/+$/, "");
}

function getAllowedOrigins() {
  const raw =
    process.env.CORS_ORIGINS ??
    process.env.FRONTEND_URLS ??
    "http://localhost:3000";

  const origins = parseAllowedOrigins(raw)
    .map((value) => normalizeOrigin(value))
    .filter(Boolean);

  return [...new Set(origins)];
}

function buildCorsOptions() {
  // Temporary escape hatch for debugging:
  // - Reflects any request origin (works with credentials=true)
  // - Do NOT keep enabled in production long-term
  const allowAll = process.env.CORS_ALLOW_ALL === "true";
  if (allowAll) {
    return {
      origin(origin, callback) {
        // Allow non-browser clients (curl/postman) that don't send Origin.
        if (!origin) return callback(null, true);
        return callback(null, true);
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "X-CSRF-Token"],
    };
  }

  const allowedOrigins = getAllowedOrigins();
  const allowedSet = new Set(allowedOrigins);

  return {
    origin(origin, callback) {
      // Allow non-browser clients (curl/postman) that don't send Origin.
      if (!origin) return callback(null, true);

      const normalized = normalizeOrigin(origin);
      return callback(null, allowedSet.has(normalized));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-CSRF-Token"],
  };
}

module.exports = { buildCorsOptions, getAllowedOrigins };
