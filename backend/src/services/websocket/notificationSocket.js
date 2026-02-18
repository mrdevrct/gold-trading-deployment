const WebSocket = require("ws");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const { SECURITY_CONFIG } = require("../../config/security");
const { WS_EVENTS, TIMEOUTS, USER_ROLES } = require("../../config/constants");
const { redisOps } = require("../../config/redis");
const { REDIS_CHANNELS } = require("../../config/constants");
const logger = require("../../utils/logger");
const observability = require("../../utils/observability");
const { checkBan } = require("../../middleware/rateLimiter");
const ACCOUNT_BAN_ENABLED =
  SECURITY_CONFIG.USER_BAN.ENABLED &&
  process.env.ACCOUNT_BAN_ENABLED !== "false";
const WS_LOG_USER_UPDATED = process.env.WS_LOG_USER_UPDATED === "true";
const WS_LOG_USER_ID = process.env.WS_LOG_USER_ID
  ? Number(process.env.WS_LOG_USER_ID)
  : null;

class NotificationSocketService {
  constructor() {
    this.wss = null;
    this.connections = new Map(); // userId -> ws connection
    this.priceBatchBuffer = new Map(); // productType -> update
    this.priceBatchTimer = null;
    this.instanceId =
      process.env.INSTANCE_ID ||
      (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
    this.userUpdatedSendCount = new Map(); // userId -> count
    this.priceSeq = 0;
  }

  nextPriceSeq() {
    this.priceSeq += 1;
    return this.priceSeq;
  }

  /**
   * Initialize WebSocket server for user notifications
   */
  initialize(server) {
    // Use noServer: true like test server
    this.wss = new WebSocket.Server({ noServer: true });

    this.wss.on("connection", this.handleConnection.bind(this));

    // Store server reference
    this.server = server;

    // Subscribe to Redis pub/sub for notifications
    this.subscribeToNotifications();

    logger.info("Notification WebSocket server initialized");
  }

  /**
   * Handle upgrade request (called from central upgrade handler)
   */
  handleUpgrade(request, socket, head) {
    // Verify client before upgrading (sync version for JWT)
    const info = { req: request };
    this.verifyClient(info, (result, code, message) => {
      if (result) {
        this.wss.handleUpgrade(request, socket, head, (ws) => {
          request.user = info.req.user;
          this.wss.emit("connection", ws, request);
        });
      } else {
        socket.write(`HTTP/1.1 ${code} ${message}\r\n\r\n`);
        socket.destroy();
      }
    });
  }

  /**
   * Verify client JWT token
   */
  verifyClient(info, callback) {
    try {
      const url = new URL(info.req.url, "ws://localhost");
      const token = url.searchParams.get("token");

      if (!token) {
        return callback(false, 401, "Token required");
      }

      jwt.verify(token, SECURITY_CONFIG.JWT.SECRET, (err, decoded) => {
        if (err) {
          return callback(false, 401, "Invalid token");
        }

        // Block banned users from opening WebSocket (except super admin to prevent lockout)
        if (decoded?.role === "super_admin") {
          info.req.user = decoded;
          return callback(true);
        }

        if (!ACCOUNT_BAN_ENABLED) {
          info.req.user = decoded;
          return callback(true);
        }

        checkBan(`user:${decoded.id}`)
          .then((ban) => {
            if (ban) {
              return callback(false, 403, "Account banned");
            }
            info.req.user = decoded;
            callback(true);
          })
          .catch((error) => {
            logger.error("Notification WS ban check failed", {
              error: error.message,
            });
            // در صورت خطا در Redis، اتصال را قطع نکنیم تا کاربران بن‌شده قفل نمانند
            info.req.user = decoded;
            callback(true);
          });
      });
    } catch (error) {
      logger.error("Notification WS: Verification error", {
        error: error.message,
      });
      callback(false, 500, "Internal error");
    }
  }

  /**
   * Handle new connection
   */
  handleConnection(ws, req) {
    const userId = req.user.id;

    logger.info(`User ${userId} connected to notifications WebSocket`);

    this.connections.set(userId, ws);

    ws.isAlive = true;
    ws.userId = userId;
    ws.userRole = req.user.role;

    ws.on("pong", () => {
      ws.isAlive = true;
    });

    ws.on("message", (data) => this.handleMessage(ws, userId, data));

    ws.on("close", () => this.handleClose(userId));

    ws.on("error", (error) => {
      logger.error(`User ${userId} WebSocket error`, { error: error.message });
    });

    // Send connection confirmation
    this.sendToUser(userId, {
      type: "connected",
      message: "متصل به سیستم اعلان‌ها",
      timestamp: Date.now(),
    });
  }

  /**
   * Handle incoming messages from users
   */
  handleMessage(ws, userId, data) {
    try {
      const message = JSON.parse(data);

      if (message.type === WS_EVENTS.HEARTBEAT) {
        this.sendMessage(ws, {
          type: WS_EVENTS.HEARTBEAT,
          timestamp: Date.now(),
        });
      }
    } catch (error) {
      logger.error(`User ${userId} sent invalid message`, {
        error: error.message,
      });
    }
  }

  /**
   * Handle connection close
   */
  handleClose(userId) {
    logger.info(`User ${userId} disconnected from notifications`);
    observability.count("ws.notification.disconnects");
    this.connections.delete(userId);
  }

  /**
   * Send notification to specific user
   */
  sendToUser(userId, notification) {
    const ws = this.connections.get(userId);

    if (ws && ws.readyState === WebSocket.OPEN) {
      this.sendMessage(ws, notification);
      return true;
    }

    return false;
  }

  /**
   * Send message to WebSocket
   */
  sendMessage(ws, message) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));

      if (WS_LOG_USER_UPDATED) {
        const type = message?.type || message?.event;
        if (type === WS_EVENTS.USER_UPDATED || type === "user_updated") {
          const userId = ws.userId ?? message?.data?.userId ?? message?.data?.id ?? null;
          if (WS_LOG_USER_ID === null || userId === WS_LOG_USER_ID) {
            const key = userId ?? "unknown";
            const next = (this.userUpdatedSendCount.get(key) || 0) + 1;
            this.userUpdatedSendCount.set(key, next);
            logger.warn("WS user_updated delivered", {
              userId,
              count: next,
              source: message?.data?.source ?? null,
              updatedBy: message?.data?.updatedBy ?? message?.data?.adminId ?? null,
              instanceId: this.instanceId,
            });
          }
        }
      }
    }
  }

  /**
   * Send notification to admin/super admin connections
   */
  sendToAdmins(notification) {
    this.connections.forEach((ws) => {
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      if (ws.userRole !== USER_ROLES.ADMIN && ws.userRole !== USER_ROLES.SUPER_ADMIN) {
        return;
      }
      this.sendMessage(ws, notification);
    });
  }

  /**
   * Broadcast to all connected users
   */
  broadcast(notification) {
    this.connections.forEach((ws, userId) => {
      this.sendToUser(userId, notification);
    });
  }

  /**
   * Send notification and store in queue if user offline
   */
  async sendNotification(userId, notification) {
    const sent = this.sendToUser(userId, notification);

    if (!sent) {
      // User is offline, store in Redis queue
      await this.queueNotification(userId, notification);
    }

    return sent;
  }

  /**
   * Queue notification in Redis
   */
  async queueNotification(userId, notification) {
    try {
      const key = `notif:queue:${userId}`;
      await redisOps.lpush(key, {
        ...notification,
        queuedAt: Date.now(),
      });

      logger.info(`Notification queued for user ${userId}`);
    } catch (error) {
      logger.error("Failed to queue notification", {
        userId,
        error: error.message,
      });
    }
  }

  /**
   * Get queued notifications for user
   */
  async getQueuedNotifications(userId) {
    try {
      const key = `notif:queue:${userId}`;
      const notifications = [];

      // Get up to 50 notifications
      for (let i = 0; i < 50; i++) {
        const notif = await redisOps.rpop(key);
        if (!notif) break;
        notifications.push(notif);
      }

      return notifications;
    } catch (error) {
      logger.error("Failed to get queued notifications", {
        userId,
        error: error.message,
      });
      return [];
    }
  }

  /**
   * Subscribe to Redis pub/sub for notifications
   */
  async subscribeToNotifications() {
    try {
      const subscribed = await redisOps.subscribe(
        REDIS_CHANNELS.NOTIFICATION,
        (message) => {
          this.handleRedisNotification(message);
        }
      );

      if (subscribed) {
        logger.info("Subscribed to Redis notification channel");
      } else {
        logger.warn(
          "Redis pub/sub disabled or unavailable; notifications stay single-instance"
        );
      }
    } catch (error) {
      logger.error("Failed to subscribe to notifications", {
        error: error.message,
      });
    }
  }

  /**
   * Handle notification from Redis pub/sub
   */
  handleRedisNotification(message) {
    try {
      const { userId, notification, origin } = message || {};

      // Avoid echoing our own publishes back to local clients
      if (origin && origin === this.instanceId) {
        return;
      }

      if (userId) {
        // Send to specific user
        this.sendNotification(userId, notification);
      } else {
        // Broadcast to all
        this.broadcast(notification);
      }
    } catch (error) {
      logger.error("Error handling Redis notification", {
        error: error.message,
      });
    }
  }

  /**
   * Publish notification via Redis (for multi-server setup)
   */
  async publishNotification(userId, notification) {
    try {
      await redisOps.publish(REDIS_CHANNELS.NOTIFICATION, {
        userId,
        notification,
        origin: this.instanceId,
      });
    } catch (error) {
      logger.error("Failed to publish notification", { error: error.message });
    }
  }

  /**
   * Broadcast locally and publish to other instances via Redis (if available).
   */
  async broadcastCluster(notification) {
    this.broadcast(notification);
    await this.publishNotification(null, notification);
  }

  /**
   * Send price change notification to users (debounced + batch capable)
   */
  async notifyPriceChange(
    productType,
    newPrice,
    {
      timestamp = Date.now(),
      isAvailable = undefined,
      tradingOpen = undefined,
      tradingOpenGlobal = undefined,
      source = undefined,
      raw_data = undefined,
      rawData = undefined,
    } = {}
  ) {
    const update = {
      productType,
      product_type: productType,
      price: newPrice,
      timestamp,
      isAvailable,
      tradingOpen,
      trading_open: tradingOpen,
      tradingOpenGlobal,
      trading_open_global: tradingOpenGlobal,
      source,
      raw_data: raw_data ?? rawData,
    };

    this.queuePriceUpdate(update);
  }

  queuePriceUpdate(update) {
    // Deduplicate per product within the window; last update wins
    this.priceBatchBuffer.set(update.productType, update);

    if (!this.priceBatchTimer) {
      this.priceBatchTimer = setTimeout(
        () => this.flushPriceBatch(),
        TIMEOUTS.PRICE_BATCH_WINDOW_MS
      );
    }
  }

  flushPriceBatch() {
    const updates = Array.from(this.priceBatchBuffer.values());
    observability.observe("ws.price.batch_size", updates.length);
    this.priceBatchBuffer.clear();
    if (this.priceBatchTimer) {
      clearTimeout(this.priceBatchTimer);
      this.priceBatchTimer = null;
    }

    if (updates.length === 0) return;

    const threshold = TIMEOUTS.PRICE_BATCH_THRESHOLD || 5;
    if (updates.length > threshold) {
      const seq = this.nextPriceSeq();
      const globalFlag =
        updates.find((u) => u.tradingOpenGlobal !== undefined)?.tradingOpenGlobal ??
        updates.find((u) => u.trading_open_global !== undefined)?.trading_open_global ??
        null;

      const batchPayload = {
        type: WS_EVENTS.PRICE_BATCH_CHANGED,
        event: WS_EVENTS.PRICE_BATCH_CHANGED,
        seq,
        data: {
          products: updates.map((u) => ({
            productType: u.productType,
            product_type: u.product_type,
            price: u.price,
            timestamp: u.timestamp,
            isAvailable: u.isAvailable,
            tradingOpen: u.tradingOpen,
            trading_open: u.trading_open ?? u.tradingOpen,
            source: u.source,
            raw_data: u.raw_data,
          })),
          tradingOpenGlobal: globalFlag,
          trading_open_global: globalFlag,
        },
      };

      this.broadcastCluster(batchPayload);
      return;
    }

    // Small set: emit individual events to keep existing behavior
    updates.forEach((u) => {
      const seq = this.nextPriceSeq();
      const notification = {
        type: WS_EVENTS.PRICE_CHANGED,
        event: WS_EVENTS.PRICE_CHANGED,
        seq,
        data: {
          productType: u.productType,
          price: u.price,
          timestamp: u.timestamp,
          isAvailable: u.isAvailable,
          tradingOpen: u.tradingOpen,
          trading_open: u.trading_open ?? u.tradingOpen,
          tradingOpenGlobal: u.tradingOpenGlobal,
          trading_open_global: u.trading_open_global ?? u.tradingOpenGlobal,
          source: u.source,
          raw_data: u.raw_data,
        },
      };

      this.broadcastCluster(notification);
    });
  }

  /**
   * Send global trading status change notification
   */
  async notifyGlobalTradingStatus(status) {
    try {
      const normalized = {
        ...status,
        trading_open:
          status.trading_open !== undefined
            ? status.trading_open
            : status.tradingOpen !== undefined
            ? status.tradingOpen
            : status.isOpen,
        tradingOpen:
          status.tradingOpen !== undefined
            ? status.tradingOpen
            : status.trading_open !== undefined
            ? status.trading_open
            : status.isOpen,
      };

      const payloads = [
        {
          type: WS_EVENTS.TRADING_STATUS_CHANGED,
          event: WS_EVENTS.TRADING_STATUS_CHANGED,
          data: normalized,
        },
        {
          type: WS_EVENTS.GLOBAL_TRADING_STATUS_CHANGED,
          event: WS_EVENTS.GLOBAL_TRADING_STATUS_CHANGED,
          data: normalized,
        },
      ];

      payloads.forEach((payload) => this.broadcast(payload));
    } catch (error) {
      logger.error("Failed to notify global trading status change", {
        error: error.message,
      });
    }
  }

  /**
   * Send per-product trading status change notification
   */
  async notifyProductTradingStatus(productType, tradingOpen, meta = {}) {
    try {
      const payload = {
        type: WS_EVENTS.PRODUCT_TRADING_STATUS_CHANGED,
        event: WS_EVENTS.PRODUCT_TRADING_STATUS_CHANGED,
        data: {
          productType,
          product_type: productType,
          tradingOpen: Boolean(tradingOpen),
          trading_open: Boolean(tradingOpen),
          reason: meta.reason ?? null,
          updatedBy: meta.updatedBy ?? null,
          timestamp: meta.timestamp || Date.now(),
        },
      };

      this.broadcast(payload);
    } catch (error) {
      logger.error("Failed to notify product trading status change", {
        productType,
        error: error.message,
      });
    }
  }

  /**
   * Send order update notification to user
   */
  /**
   * Send order update notification to user
   */
  async notifyOrderCreated(userId, payload) {
    const wsMessage = {
      type: WS_EVENTS.ORDER_CREATED,
      event: "order_created",
      data: {
        order_id: payload.order_id,
        status: payload.status,
        payment_status: payload.payment_status,
        amount: payload.amount,
        product_type: payload.product_type,
        total_price: payload.total_price,
        created_at: payload.created_at,
      },
      timestamp: Date.now(),
    };

    await this.sendNotification(userId, wsMessage);
  }

  async notifyOrderUpdate(userId, notification) {
    // notification is a Sequelize model instance
    const wsMessage = {
      type: WS_EVENTS.ORDER_UPDATED,
      event: "order_updated",
      data: {
        notification_id: notification.id,
        title: notification.title,
        message: notification.message,
        ...notification.data, // Spread the data field (order_id, status, etc.)
        created_at: notification.created_at,
      },
      timestamp: Date.now(),
    };

    await this.sendNotification(userId, wsMessage);
  }

  notifyAdminsOrderCreated(payload) {
    const wsMessage = {
      type: WS_EVENTS.ORDER_CREATED,
      event: "order_created",
      data: payload,
      timestamp: Date.now(),
    };

    this.sendToAdmins(wsMessage);
  }

  notifyAdminsOrderUpdate(payload) {
    const wsMessage = {
      type: WS_EVENTS.ORDER_UPDATED,
      event: "order_updated",
      data: payload,
      timestamp: Date.now(),
    };

    this.sendToAdmins(wsMessage);
  }

  /**
   * Start heartbeat interval
   */
  startHeartbeat() {
    this.heartbeatInterval = setInterval(() => {
      this.connections.forEach((ws, userId) => {
        if (ws.isAlive === false) {
          logger.info(`User ${userId} heartbeat timeout`);
          return ws.terminate();
        }

        ws.isAlive = false;
        ws.ping();
      });
    }, TIMEOUTS.WEBSOCKET_PING_INTERVAL * 1000);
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
   * Get connected user IDs
   */
  getConnectedUsers() {
    return Array.from(this.connections.keys());
  }

  /**
   * Check if user is connected
   */
  isUserConnected(userId) {
    const ws = this.connections.get(userId);
    return ws && ws.readyState === WebSocket.OPEN;
  }

  /**
   * Close all connections
   */
  closeAll() {
    this.connections.forEach((ws) => ws.close());
    this.connections.clear();
    this.stopHeartbeat();
  }
}

module.exports = new NotificationSocketService();
