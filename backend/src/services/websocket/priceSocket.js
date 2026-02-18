const WebSocket = require("ws");
const hmacService = require("../auth/hmacService");
const { redisOps, REDIS_KEYS } = require("../../config/redis");
const { WS_EVENTS, TIMEOUTS, PRICE_SOURCES } = require("../../config/constants");
const logger = require("../../utils/logger");
const priceCache = require("../pricing/priceCache");
const priceSelector = require("../pricing/priceSelector");
const notificationSocket = require("./notificationSocket");
const tradingAvailabilityService = require("../pricing/tradingAvailabilityService");
const tradingStatusService = require("../trading/tradingStatusService");
const observability = require("../../utils/observability");
const PRICE_DEBUG_LOGS = process.env.PRICE_DEBUG_LOGS === "true";
const PRICE_HISTORY_FLUSH_MS =
  Number.parseInt(process.env.PRICE_HISTORY_FLUSH_MS, 10) || 250;
const PRICE_HISTORY_MAX_BATCH =
  Number.parseInt(process.env.PRICE_HISTORY_MAX_BATCH, 10) || 100;

const ALLOWED_PRICE_SOURCES = new Set(Object.values(PRICE_SOURCES));
const PRICE_SOURCE_ALIASES = {
  "ztsgold.ir": PRICE_SOURCES.SITE1,
  ztsgold: PRICE_SOURCES.SITE1,
};

const sanitizePriceSource = (source) => {
  const normalized = (source || "").toString().trim().toLowerCase();
  if (!normalized) return PRICE_SOURCES.SITE1;

  if (PRICE_SOURCE_ALIASES[normalized]) {
    return PRICE_SOURCE_ALIASES[normalized];
  }

  if (ALLOWED_PRICE_SOURCES.has(normalized)) {
    return normalized;
  }

  const slug = normalized.replace(/[^a-z0-9]+/g, "_");
  if (ALLOWED_PRICE_SOURCES.has(slug)) {
    return slug;
  }

  return PRICE_SOURCES.SITE1;
};

class PriceSocketService {
  constructor() {
    this.wss = null;
    this.connections = new Map(); // extId -> ws connection
    this.priceHistoryQueue = [];
    this.priceHistoryFlushTimer = null;
    this.ackSeq = 0;
  }

  nextAckSeq() {
    this.ackSeq += 1;
    return this.ackSeq;
  }

  /**
   * Initialize WebSocket server for price updates
   */
  initialize(server) {
    // Use noServer: true like test server
    this.wss = new WebSocket.Server({ noServer: true });

    this.wss.on("connection", async (ws, req) => {
      this.handleConnection(ws, req);
    });

    // Also listen for errors
    this.wss.on("error", (error) => {
      logger.error("Price WS server error", { error: error.message });
    });

    // Store server reference for handleUpgrade
    this.server = server;

    logger.info("Price WebSocket server initialized");
  }

  /**
   * Handle upgrade request (called from central upgrade handler)
   */
  async handleUpgrade(request, socket, head) {
    // Verify client before upgrading
    const info = { req: request };
    await new Promise((resolve) => {
      this.verifyClient(info, (result, code, message) => {
        if (result) {
          this.wss.handleUpgrade(request, socket, head, (ws) => {
            // Attach extId to request for handleConnection
            request.extId = info.req.extId;
            this.wss.emit("connection", ws, request);
          });
          resolve();
        } else {
          socket.write(`HTTP/1.1 ${code} ${message}\r\n\r\n`);
          socket.destroy();
          resolve();
        }
      });
    });
  }

  /**
   * Verify client connection (HMAC handshake)
   */
  async verifyClient(info, callback) {
    try {
      const url = new URL(info.req.url, "ws://localhost");
      const extId = url.searchParams.get("extId");
      const nonce = url.searchParams.get("nonce");
      const timestamp = parseInt(url.searchParams.get("timestamp"));
      const signature = url.searchParams.get("signature");

      if (!extId || !nonce || !timestamp || !signature) {
        logger.logSecurity("Price WS: Missing handshake parameters", {
          extId,
          hasNonce: !!nonce,
          hasTimestamp: !!timestamp,
          hasSignature: !!signature,
        });
        return callback(false, 400, "Missing parameters");
      }

      // Verify HMAC signature (async version handles nonce checking in Redis)
      const verification = await hmacService.verifyExtensionHandshake(
        extId,
        nonce,
        timestamp,
        signature
      );

      if (!verification.valid) {
        logger.logSecurity("Price WS: Handshake verification failed", {
          extId,
          reason: verification.reason,
          message: verification.message,
        });
        return callback(false, 403, verification.message);
      }

      // Store extId for later use
      info.req.extId = extId;
      logger.logExtension(extId, "Price WS handshake verified", {
        timestamp,
      });

      callback(true);
    } catch (error) {
      logger.error("Price WS: Verification error", {
        error: error.message,
        stack: error.stack,
      });
      callback(false, 500, "Internal error");
    }
  }

  /**
   * Handle new connection
   */
  handleConnection(ws, req) {
    const extId = req.extId;

    logger.logExtension(extId, "Connected to price WebSocket");

    // Store connection
    this.connections.set(extId, ws);

    // Register extension as active
    this.registerExtension(extId);

    // Setup heartbeat
    ws.isAlive = true;
    ws.on("pong", () => {
      ws.isAlive = true;
    });

    // Handle messages
    ws.on("message", (data) => {
      this.handleMessage(ws, extId, data);
    });

    // Handle close
    ws.on("close", () => {
      this.handleClose(extId);
    });

    // Handle errors
    ws.on("error", (error) => {
      logger.logExtension(extId, "WebSocket error", { error: error.message });
    });

    // Send acknowledgment
    this.sendMessage(ws, {
      type: "connected",
      message: "Connected successfully",
      extId,
    });
  }

  /**
   * Handle incoming messages from extension
   */
  async handleMessage(ws, extId, data) {
    try {
      const rawData = data.toString();
      const message = JSON.parse(rawData);

      switch (message.type) {
        case WS_EVENTS.PRICE_UPDATE:
        case "price_update":
        case "send_prices": // Extension uses "send_prices" type
          // Normalize message type to price_update for processing
          if (message.type === "send_prices") {
            message.type = WS_EVENTS.PRICE_UPDATE;
          }
          await this.handlePriceUpdate(ws, extId, message);
          break;

        case WS_EVENTS.HEARTBEAT:
        case "heartbeat":
        case "ping":
          this.sendMessage(ws, {
            type: WS_EVENTS.HEARTBEAT,
            timestamp: Date.now(),
          });
          break;

        default:
          logger.warn("Unknown message type from extension", {
            extId,
            type: message.type,
          });
      }
    } catch (error) {
      logger.logError(error, null, { extId, context: "handleMessage" });
      this.sendMessage(ws, {
        type: WS_EVENTS.ERROR,
        message: "Invalid message format",
      });
    }
  }

  /**
   * Handle price update from extension
   */
  async handlePriceUpdate(ws, extId, message) {
    const startedAt = Date.now();
    const messageId = message?.messageId || message?.message_id || null;

    const sendAck = (success, extra = {}) => {
      const processedAt = Date.now();
      const seq = this.nextAckSeq();
      this.sendMessage(ws, {
        type: WS_EVENTS.PRICE_UPDATE_ACK,
        event: WS_EVENTS.PRICE_UPDATE_ACK,
        seq,
        ackSeq: seq,
        success,
        messageId,
        extId,
        receivedAt: startedAt,
        processedAt,
        durationMs: processedAt - startedAt,
        ...extra,
      });
    };

    try {
      let { prices, timestamp } = message;

      if (!prices || !timestamp) {
        logger.warn("Invalid price update format", { extId });
        sendAck(false, { code: "INVALID_FORMAT", error: "prices/timestamp missing" });
        return;
      }

      // Normalize timestamp: convert ISO string to number if needed
      if (typeof timestamp === "string") {
        timestamp = new Date(timestamp).getTime();
      }

      const productCount = Object.keys(prices).length;
      if (PRICE_DEBUG_LOGS) {
        logger.logExtension(extId, "Price update payload received", {
          timestamp,
          productsCount: productCount,
        });
      }

      // Verify HMAC signature if present
      if (message.signature) {
        const payload = `${extId}|${timestamp}|${JSON.stringify(prices)}`;
        const isValid = hmacService.verifySignature(
          payload,
          message.signature
        );

        if (!isValid) {
          logger.logSecurity("Invalid price update signature", { extId });
          sendAck(false, { code: "INVALID_SIGNATURE", error: "signature check failed" });
          return;
        }
      }

      // Fetch current trading flags/status once per payload
      const fetchStateStartedAt = Date.now();
      const [tradingStatus, flagsMap] = await Promise.all([
        tradingStatusService.getStatus(),
        tradingAvailabilityService.getFlagsMap(),
      ]);
      observability.observe(
        "ws.price.stage.fetch_state_ms",
        Date.now() - fetchStateStartedAt
      );

      const globalTradingOpen = tradingStatus?.isOpen !== false;
      const pendingUpdates = [];

      // Process each product type
      for (const [productType, sourcePrices] of Object.entries(prices)) {
        // Select best price
        const bestPrice = priceSelector.selectBestPrice(
          productType,
          sourcePrices
        );
        const allSourcesZero = priceSelector.areAllSourcesZero(sourcePrices);

        if (bestPrice) {
          const sanitizedSource = sanitizePriceSource(bestPrice.source);

          if (!ALLOWED_PRICE_SOURCES.has(bestPrice.source)) {
            logger.warn("Received price from unknown source; sanitized", {
              productType,
              originalSource: bestPrice.source,
              sanitizedSource,
            });
          }

          logger.logPrice(productType, "Price updated", {
            source: sanitizedSource,
            value: bestPrice.value,
          });

          const availability = tradingAvailabilityService.computeAvailability(
            productType,
            { value: bestPrice.value, allSourcesZero },
            flagsMap
          );

          const finalIsAvailable = Boolean(
            availability.isAvailable && globalTradingOpen
          );
          const productTradingOpen = Boolean(
            availability.isEnabledByAdmin && globalTradingOpen
          );

          const updateTimestamp = timestamp || Date.now();

          pendingUpdates.push({
            productType,
            sourcePrices,
            bestPrice,
            sanitizedSource,
            updateTimestamp,
            finalIsAvailable,
            productTradingOpen,
            globalTradingOpen,
          });
        } else if (allSourcesZero) {
          // همه سورس‌ها صفر هستند: به‌جای بازنویسی قیمت با صفر، از این به‌روزرسانی عبور می‌کنیم
          // تا قیمت قبلی حفظ شود و لاگ هشدار هم ندهیم.
          logger.debug("All sources returned zero price - skipping update", {
            service: "pricing",
            productType,
            extId,
          });
        }
      }

      if (pendingUpdates.length > 0) {
        const cachePayload = pendingUpdates.reduce((acc, update) => {
          acc[update.productType] = {
            ...update.bestPrice,
            source: update.sanitizedSource,
          };
          return acc;
        }, {});

        const cacheStartedAt = Date.now();
        await priceCache.setMultiplePrices(cachePayload);
        observability.observe("ws.price.stage.cache_ms", Date.now() - cacheStartedAt);

        const notifyQueueStartedAt = Date.now();
        pendingUpdates.forEach((update) => {
          const {
            productType,
            sourcePrices,
            bestPrice,
            sanitizedSource,
            updateTimestamp,
            finalIsAvailable,
            productTradingOpen,
            globalTradingOpen: tradingOpenGlobal,
          } = update;

          notificationSocket.notifyPriceChange(productType, bestPrice.value, {
            timestamp: updateTimestamp,
            isAvailable: finalIsAvailable,
            tradingOpen: productTradingOpen,
            tradingOpenGlobal,
            source: sanitizedSource,
            raw_data: sourcePrices,
          });

          this.queuePriceHistory({
            product_type: productType,
            source: sanitizedSource,
            value: bestPrice.value,
            is_best_price: true,
            raw_data: JSON.stringify(sourcePrices),
            metadata: {
              extId,
              timestamp,
              originalSource: bestPrice.source,
            },
            scraped_at: new Date(),
          });
        });
        observability.observe(
          "ws.price.stage.notify_queue_ms",
          Date.now() - notifyQueueStartedAt
        );
      }

      observability.observe("ws.price.products_received", productCount);
      observability.observe("ws.price.products_processed", pendingUpdates.length);

      // Update extension last seen (non-blocking to keep ACK path lean)
      const activityStartedAt = Date.now();
      this.updateExtensionActivity(extId)
        .then(() => {
          observability.observe(
            "ws.price.stage.extension_activity_ms",
            Date.now() - activityStartedAt
          );
        })
        .catch((activityError) => {
          logger.error("Failed to update extension activity", {
            extId,
            error: activityError.message,
          });
          observability.observe(
            "ws.price.stage.extension_activity_ms",
            Date.now() - activityStartedAt
          );
        });
      const durationMs = Date.now() - startedAt;
      observability.observe("ws.price.handle_update_ms", durationMs);
      sendAck(true, {
        productsReceived: productCount,
        productsProcessed: pendingUpdates.length,
        tradingOpenGlobal: globalTradingOpen,
      });
    } catch (error) {
      logger.logError(error, null, { extId, context: "handlePriceUpdate" });
      const durationMs = Date.now() - startedAt;
      observability.observe("ws.price.handle_update_ms", durationMs);
      sendAck(false, {
        code: "PROCESSING_ERROR",
        error: error.message,
      });
    }
  }

  /**
   * Handle connection close
   */
  handleClose(extId) {
    logger.logExtension(extId, "Disconnected from price WebSocket");
    observability.count("ws.price.disconnects");
    this.connections.delete(extId);
    this.unregisterExtension(extId);
  }

  queuePriceHistory(entry) {
    this.priceHistoryQueue.push(entry);

    if (this.priceHistoryQueue.length >= PRICE_HISTORY_MAX_BATCH) {
      this.flushPriceHistory();
      return;
    }

    if (this.priceHistoryFlushTimer) return;
    this.priceHistoryFlushTimer = setTimeout(
      () => this.flushPriceHistory(),
      PRICE_HISTORY_FLUSH_MS
    );
    this.priceHistoryFlushTimer.unref?.();
  }

  async flushPriceHistory() {
    if (this.priceHistoryFlushTimer) {
      clearTimeout(this.priceHistoryFlushTimer);
      this.priceHistoryFlushTimer = null;
    }

    if (this.priceHistoryQueue.length === 0) return;
    const batch = this.priceHistoryQueue.splice(0, PRICE_HISTORY_MAX_BATCH);

    try {
      const { Price } = require("../../models");
      await Price.bulkCreate(batch);
      observability.observe("ws.price.history_batch_size", batch.length);
    } catch (error) {
      logger.error("Failed to persist price history batch", {
        count: batch.length,
        error: error.message,
      });
      // Best-effort: drop batch to protect hot-path latency.
    }
  }

  /**
   * Register extension as active
   */
  async registerExtension(extId) {
    try {
      const sessionKey = REDIS_KEYS.EXTENSION_SESSION(extId);
      await redisOps.setex(sessionKey, TIMEOUTS.SESSION_TTL, {
        extId,
        connectedAt: Date.now(),
        lastActivity: Date.now(),
        type: "price",
      });

      // Add to active extensions list (deduplicated)
      await redisOps.lrem(REDIS_KEYS.EXTENSION_ACTIVE, 0, extId);
      await redisOps.lpush(REDIS_KEYS.EXTENSION_ACTIVE, extId);
    } catch (error) {
      logger.error("Failed to register extension", {
        extId,
        error: error.message,
      });
    }
  }

  /**
   * Unregister extension
   */
  async unregisterExtension(extId) {
    try {
      const sessionKey = REDIS_KEYS.EXTENSION_SESSION(extId);
      await redisOps.del(sessionKey);

      // Remove from active extensions list
      await redisOps.lrem(REDIS_KEYS.EXTENSION_ACTIVE, 0, extId);
    } catch (error) {
      logger.error("Failed to unregister extension", {
        extId,
        error: error.message,
      });
    }
  }

  /**
   * Update extension last activity
   */
  async updateExtensionActivity(extId) {
    try {
      const sessionKey = REDIS_KEYS.EXTENSION_SESSION(extId);
      await redisOps.setex(sessionKey, TIMEOUTS.SESSION_TTL, {
        extId,
        lastActivity: Date.now(),
        type: "price",
      });
    } catch (error) {
      logger.error("Failed to update extension activity", {
        extId,
        error: error.message,
      });
    }
  }

  /**
   * Send message to extension
   */
  sendMessage(ws, message) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  /**
   * Broadcast message to all connected extensions
   */
  broadcast(message) {
    this.connections.forEach((ws, extId) => {
      this.sendMessage(ws, message);
    });
  }

  /**
   * Start heartbeat interval
   */
  startHeartbeat() {
    this.heartbeatInterval = setInterval(() => {
      this.connections.forEach((ws, extId) => {
        if (ws.isAlive === false) {
          logger.logExtension(
            extId,
            "Heartbeat timeout, terminating connection"
          );
          return ws.terminate();
        }

        ws.isAlive = false;
        ws.ping();
      });
    }, TIMEOUTS.EXTENSION_HEARTBEAT * 1000);
  }

  /**
   * Stop heartbeat interval
   */
  stopHeartbeat() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
    }
  }

  /**
   * Get active connections count
   */
  getActiveConnectionsCount() {
    return this.connections.size;
  }

  /**
   * Get all active extension IDs
   */
  getActiveExtensions() {
    return Array.from(this.connections.keys());
  }

  /**
   * Close all connections
   */
  closeAll() {
    this.connections.forEach((ws, extId) => {
      ws.close();
    });
    this.connections.clear();
    this.stopHeartbeat();
    if (this.priceHistoryQueue.length > 0) {
      this.flushPriceHistory();
    }
  }
}

module.exports = new PriceSocketService();
