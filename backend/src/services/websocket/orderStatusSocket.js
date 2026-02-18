const WebSocket = require("ws");
const hmacService = require("../auth/hmacService");
const { WS_EVENTS, TIMEOUTS } = require("../../config/constants");
const logger = require("../../utils/logger");
const orderProcessor = require("../order/orderProcessor");

class OrderStatusSocketService {
  constructor() {
    this.wss = null;
    this.connections = new Map();
  }

  /**
   * Initialize WebSocket server for order status updates
   */
  initialize(server) {
    // Use noServer: true like test server
    this.wss = new WebSocket.Server({ noServer: true });

    this.wss.on("connection", this.handleConnection.bind(this));

    // Store server reference
    this.server = server;

    logger.info("Order Status WebSocket server initialized");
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
        logger.logSecurity("Order Status WS: Missing handshake parameters");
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
        logger.logSecurity("Order Status WS: Handshake verification failed", {
          extId,
          reason: verification.reason,
        });
        return callback(false, 403, verification.message);
      }

      info.req.extId = extId;
      logger.logExtension(extId, "Order Status WS handshake verified", {
        timestamp,
      });
      callback(true);
    } catch (error) {
      logger.error("Order Status WS: Verification error", {
        error: error.message,
      });
      callback(false, 500, "Internal error");
    }
  }

  /**
   * Handle new connection
   */
  handleConnection(ws, req) {
    const extId = req.extId;

    logger.logExtension(extId, "Connected to order status WebSocket");

    this.connections.set(extId, ws);

    ws.isAlive = true;
    ws.on("pong", () => {
      ws.isAlive = true;
    });

    ws.on("message", (data) => this.handleMessage(ws, extId, data));
    ws.on("close", () => this.handleClose(extId));

    this.sendMessage(ws, {
      type: "connected",
      message: "Connected to order status channel",
      extId,
    });
  }

  /**
   * Handle incoming order status updates from extension
   */
  async handleMessage(ws, extId, data) {
    try {
      const message = JSON.parse(data);

      if (message.type === WS_EVENTS.ORDER_STATUS_UPDATE) {
        await this.handleOrderStatusUpdate(extId, message);
      } else if (message.type === WS_EVENTS.HEARTBEAT) {
        this.sendMessage(ws, {
          type: WS_EVENTS.HEARTBEAT,
          timestamp: Date.now(),
        });
      }
    } catch (error) {
      logger.logError(error, null, { extId, context: "handleMessage" });
    }
  }

  /**
   * Handle order status update from extension
   */
  async handleOrderStatusUpdate(extId, message) {
    try {
      const { order_id, status, message: statusMessage, result } = message;

      if (!order_id || !status) {
        logger.warn("Invalid order status update", { extId, message });
        return;
      }

      // Verify signature if present
      if (message.signature) {
        const payload = `${order_id}|${status}|${statusMessage || ""}`;
        const isValid = hmacService.verifySignature(payload, message.signature);

        if (!isValid) {
          logger.logSecurity("Invalid order status signature", {
            extId,
            order_id,
          });
          return;
        }
      }

      // Update order in database
      await orderProcessor.updateOrderStatus(order_id, {
        status,
        message: statusMessage,
        result,
        updated_by_extension: extId,
      });

      logger.logOrder(order_id, "Status updated", { status, extId });

      // Send acknowledgment to extension
      this.sendMessage(this.connections.get(extId), {
        type: "order_status_ack",
        order_id,
        received: true,
      });
    } catch (error) {
      logger.logError(error, null, {
        extId,
        context: "handleOrderStatusUpdate",
      });
    }
  }

  /**
   * Handle connection close
   */
  handleClose(extId) {
    logger.logExtension(extId, "Disconnected from order status WebSocket");
    this.connections.delete(extId);
  }

  /**
   * Send message to extension
   */
  sendMessage(ws, message) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  /**
   * Start heartbeat
   */
  startHeartbeat() {
    this.heartbeatInterval = setInterval(() => {
      this.connections.forEach((ws, extId) => {
        if (ws.isAlive === false) {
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
   * Get active connections count
   */
  getActiveConnectionsCount() {
    return this.connections.size;
  }

  /**
   * Get active extension IDs
   */
  getActiveExtensions() {
    return Array.from(this.connections.keys());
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

module.exports = new OrderStatusSocketService();
