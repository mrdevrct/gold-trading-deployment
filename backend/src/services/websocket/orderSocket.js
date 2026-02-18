const WebSocket = require("ws");
const hmacService = require("../auth/hmacService");
const { redisOps, REDIS_KEYS } = require("../../config/redis");
const { WS_EVENTS, TIMEOUTS } = require("../../config/constants");
const logger = require("../../utils/logger");

class OrderSocketService {
  constructor() {
    this.wss = null;
    this.connections = new Map(); // extId -> ws connection
  }

  /**
   * Initialize WebSocket server for order execution
   */
  initialize(server) {
    // Use noServer: true like test server
    this.wss = new WebSocket.Server({ noServer: true });

    this.wss.on("connection", this.handleConnection.bind(this));

    // Store server reference
    this.server = server;

    logger.info("Order WebSocket server initialized");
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
   * Verify client connection
   */
  async verifyClient(info, callback) {
    try {
      const url = new URL(info.req.url, "ws://localhost");
      const extId = url.searchParams.get("extId");
      const nonce = url.searchParams.get("nonce");
      const timestamp = parseInt(url.searchParams.get("timestamp"));
      const signature = url.searchParams.get("signature");

      if (!extId || !nonce || !timestamp || !signature) {
        logger.logSecurity("Order WS: Missing handshake parameters");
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
        logger.logSecurity("Order WS: Handshake failed", {
          extId,
          reason: verification.reason,
        });
        return callback(false, 403, verification.message);
      }

      info.req.extId = extId;
      logger.logExtension(extId, "Order WS handshake verified", {
        timestamp,
      });
      callback(true);
    } catch (error) {
      logger.error("Order WS: Verification error", { error: error.message });
      callback(false, 500, "Internal error");
    }
  }

  /**
   * Handle new connection
   */
  handleConnection(ws, req) {
    const extId = req.extId;

    logger.logExtension(extId, "Connected to order WebSocket");

    this.connections.set(extId, ws);

    ws.isAlive = true;
    ws.on("pong", () => {
      ws.isAlive = true;
    });

    ws.on("message", (data) => this.handleMessage(ws, extId, data));
    ws.on("close", () => this.handleClose(extId));
    ws.on("error", (error) => {
      logger.logExtension(extId, "WebSocket error", { error: error.message });
    });

    this.sendMessage(ws, {
      type: "connected",
      message: "Connected to order channel",
      extId,
    });
  }

  /**
   * Handle incoming messages
   */
  async handleMessage(ws, extId, data) {
    try {
      const message = JSON.parse(data);

      switch (message.type) {
        case WS_EVENTS.HEARTBEAT:
          this.sendMessage(ws, {
            type: WS_EVENTS.HEARTBEAT,
            timestamp: Date.now(),
          });
          break;

        default:
          logger.warn("Unknown message type", { extId, type: message.type });
      }
    } catch (error) {
      logger.logError(error, null, { extId, context: "handleMessage" });
    }
  }

  /**
   * Handle connection close
   */
  handleClose(extId) {
    logger.logExtension(extId, "Disconnected from order WebSocket");
    this.connections.delete(extId);
  }

  /**
   * Send order execution request to extension
   */
  async sendOrderExecution(extId, orderData) {
    const ws = this.connections.get(extId);

    if (!ws || ws.readyState !== WebSocket.OPEN) {
      logger.error("Extension not connected", { extId });
      return false;
    }

    const message = {
      type: WS_EVENTS.ORDER_EXECUTE,
      order: orderData, // اکستنشن یک آبجکت order می‌گیرد (نه آرایه)
      timestamp: Date.now(),
    };

    // Sign the message payload (order only)
    const payload = JSON.stringify(orderData);
    message.signature = hmacService.generateSignature(payload);

    this.sendMessage(ws, message);

    logger.logOrder(orderData.order_id, "Sent to extension", { extId });

    return true;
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
   * Get available extension for order execution
   */
  async getAvailableExtension() {
    const activeExtensions = Array.from(this.connections.keys());

    if (activeExtensions.length === 0) {
      return null;
    }

    // Simple round-robin selection (can be enhanced with load balancing)
    const extId =
      activeExtensions[Math.floor(Math.random() * activeExtensions.length)];

    return extId;
  }

  /**
   * Check if extension is connected
   */
  isExtensionConnected(extId) {
    const ws = this.connections.get(extId);
    return ws && ws.readyState === WebSocket.OPEN;
  }

  /**
   * Get active connections count
   */
  getActiveConnectionsCount() {
    return this.connections.size;
  }

  /**
   * Start heartbeat
   */
  startHeartbeat() {
    this.heartbeatInterval = setInterval(() => {
      this.connections.forEach((ws, extId) => {
        if (ws.isAlive === false) {
          logger.logExtension(extId, "Heartbeat timeout");
          return ws.terminate();
        }

        ws.isAlive = false;
        ws.ping();
      });
    }, TIMEOUTS.EXTENSION_HEARTBEAT * 1000);
  }

  /**
   * Stop heartbeat
   */
  stopHeartbeat() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
    }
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

module.exports = new OrderSocketService();
