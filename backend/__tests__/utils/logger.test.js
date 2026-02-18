const fs = require("fs");
const os = require("os");
const path = require("path");

describe("utils/logger", () => {
  const originalEnv = { ...process.env };
  let tmpDir;
  let logFilePath;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "backend-logger-"));
    logFilePath = path.join(tmpDir, "storage", "logs", "backend.log");
    process.env.LOG_FILE_PATH = logFilePath;
    process.env.FILE_LOGS_ENABLED = "true";
    process.env.LOG_LEVEL = "info";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("writes structured security log JSON", () => {
    const logger = require("../../src/utils/logger");

    logger.info("PRICE_UPDATE_RECEIVED", {
      service: "pricing",
      request_id: "req-1",
      extId: "ext-1",
      access_token: "secret-token",
      status: "ok",
    });

    const contents = fs.readFileSync(logFilePath, "utf8");
    const [line] = contents.trim().split("\n");
    const parsed = JSON.parse(line);

    expect(parsed).toEqual(
      expect.objectContaining({
        level: "INFO",
        service: "pricing",
        event: "PRICE_UPDATE_RECEIVED",
        request_id: "req-1",
        outcome: "success",
        context: { status: "ok" },
      })
    );
    expect(parsed.access_token).toBeUndefined();
    expect(parsed.context.access_token).toBeUndefined();
  });

  it("does not emit price logs unless explicitly enabled", () => {
    const logger = require("../../src/utils/logger");
    logger.logPrice("gerami18", "Price updated", { value: 1000 });

    const contents = fs.readFileSync(logFilePath, "utf8");
    expect(contents).toBe("");
  });

  it("respects per-service log level overrides for noisy paths", () => {
    process.env.LOG_LEVEL = "info";
    process.env.LOG_LEVEL_ORDER = "error";
    const logger = require("../../src/utils/logger");

    logger.logOrder("ORD-1", "Sent to extension", { extensionId: "ext-1" });
    logger.error("ORDER_FAILED", { service: "order", order_id: "ORD-1" });

    const lines = fs
      .readFileSync(logFilePath, "utf8")
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));

    expect(lines).toHaveLength(1);
    expect(lines[0].level).toBe("ERROR");
    expect(lines[0].service).toBe("order");
  });

  it("emits HTTP_REQUEST events with structured fields", () => {
    const logger = require("../../src/utils/logger");
    const req = {
      ip: "127.0.0.1",
      method: "GET",
      originalUrl: "/api/auth/login",
      headers: {},
    };
    const res = { statusCode: 200 };

    logger.logRequest(req);
    logger.logResponse(req, res);

    const lines = fs
      .readFileSync(logFilePath, "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));

    expect(lines).toHaveLength(2);
    expect(lines[0]).toEqual(
      expect.objectContaining({
        level: "INFO",
        service: "http",
        event: "HTTP_REQUEST",
        ip: "127.0.0.1",
        route: "/api/auth/login",
        method: "GET",
        status_code: null,
      })
    );
    expect(lines[1]).toEqual(
      expect.objectContaining({
        level: "INFO",
        service: "http",
        event: "HTTP_REQUEST",
        ip: "127.0.0.1",
        route: "/api/auth/login",
        method: "GET",
        status_code: 200,
      })
    );
  });
});
