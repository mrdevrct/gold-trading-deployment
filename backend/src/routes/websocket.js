const priceSocket = require("../services/websocket/priceSocket");
const orderSocket = require("../services/websocket/orderSocket");
const orderStatusSocket = require("../services/websocket/orderStatusSocket");
const notificationSocket = require("../services/websocket/notificationSocket");
const logger = require("../utils/logger");

/**
 * Initialize all WebSocket servers
 */
function initializeWebSockets(server) {
  try {
    // Initialize WebSocket servers (they use noServer: true now)
    priceSocket.initialize(server);
    orderSocket.initialize(server);
    orderStatusSocket.initialize(server);
    notificationSocket.initialize(server);

    // Central upgrade handler (like test server)
    const socketMap = {
      "/ws/prices": priceSocket,
      "/ws/orders": orderSocket,
      "/ws/order-status": orderStatusSocket,
      "/ws/notifications": notificationSocket,
    };

    server.on("upgrade", (request, socket, head) => {
      const url = new URL(request.url, `http://${request.headers.host}`);
      const pathname = url.pathname;
      const handler = socketMap[pathname];

      if (!handler) {
        logger.warn("WebSocket upgrade rejected: unknown path", { pathname });
        socket.destroy();
        return;
      }

      // Let each handler verify and handle upgrade
      handler.handleUpgrade(request, socket, head);
    });

    // Start heartbeat intervals
    priceSocket.startHeartbeat();
    orderSocket.startHeartbeat();
    orderStatusSocket.startHeartbeat();
    notificationSocket.startHeartbeat();

    logger.info("✅ All WebSocket servers initialized");
  } catch (error) {
    logger.error("❌ Error initializing WebSocket servers", {
      error: error.message,
    });
    throw error;
  }
}

/**
 * Close all WebSocket connections
 */
function closeAllWebSockets() {
  try {
    priceSocket.closeAll();
    orderSocket.closeAll();
    orderStatusSocket.closeAll();
    notificationSocket.closeAll();

    logger.info("✅ All WebSocket connections closed");
  } catch (error) {
    logger.error("❌ Error closing WebSocket connections", {
      error: error.message,
    });
  }
}

/**
 * Get WebSocket statistics
 */
function getWebSocketStats() {
  return {
    priceSocket: {
      connections: priceSocket.getActiveConnectionsCount(),
      extensions: priceSocket.getActiveExtensions(),
    },
    orderSocket: {
      connections: orderSocket.getActiveConnectionsCount(),
    },
    orderStatusSocket: {
      connections: orderStatusSocket.getActiveConnectionsCount(),
    },
    notificationSocket: {
      connections: notificationSocket.getActiveConnectionsCount(),
      connectedUsers: notificationSocket.getConnectedUsers(),
    },
  };
}

module.exports = {
  initializeWebSockets,
  closeAllWebSockets,
  getWebSocketStats,
};
