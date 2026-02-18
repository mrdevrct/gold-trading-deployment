const { redisOps, REDIS_KEYS } = require("../../config/redis");
const { TIMEOUTS, ORDER_STATUS } = require("../../config/constants");
const logger = require("../../utils/logger");
const orderSocket = require("../websocket/orderSocket");
const orderProcessor = require("./orderProcessor");

class OrderQueueService {
  constructor() {
    this.isProcessing = false;
    this.processingInterval = null;
    this.expirationInterval = null;
  }

  buildOrderPayload(order, fallback = {}) {
    return {
      order_id: order.order_number,
      user_id: order.user_id,
      user_full_name: order.user?.full_name || fallback.full_name || null,
      product_type: order.product_type,
      amount: order.amount,
      total_price: order.total_price?.toString?.() ?? String(order.total_price),
      website: order.website,
      status: order.status,
      created_at: order.created_at,
    };
  }

  /**
   * Best-effort immediate dispatch (works even if Redis is down).
   */
  async dispatchNow(order, user = null, fallbackQueueData = {}) {
    const orderId = order?.order_number;
    try {
      const extensionId = await orderSocket.getAvailableExtension();
      if (!extensionId) return false;

      const updated = await orderProcessor.markOrderAsProcessing(
        orderId,
        extensionId
      );
      const payload = this.buildOrderPayload(updated, {
        full_name: user?.full_name || fallbackQueueData.full_name,
      });

      const sent = await orderSocket.sendOrderExecution(extensionId, payload);
      if (sent) {
        logger.logOrder(orderId, "Dispatched to extension (no-queue)", {
          extensionId,
        });
        return true;
      }

      // Revert status back to PENDING if send failed (best-effort).
      try {
        const Order = require("../../models/Order");
        await Order.update(
          {
            status: ORDER_STATUS.PENDING,
            processed_by_extension: null,
            processing_started_at: null,
          },
          { where: { order_number: orderId } }
        );
        await redisOps.del(REDIS_KEYS.ORDER_PROCESSING(orderId));
      } catch (revertErr) {
        logger.warn("Failed to revert order after dispatch failure", {
          orderId,
          error: revertErr.message,
        });
      }

      logger.error("Failed to send order to extension (no-queue)", {
        orderId,
        extensionId,
      });
      return false;
    } catch (error) {
      logger.error("Error dispatching order (no-queue)", {
        orderId,
        error: error.message,
      });
      return false;
    }
  }

  /**
   * Add order to queue
   */
  async enqueue(order, user = null) {
    try {
      const queueData = {
        order_id: order.order_number,
        user_id: order.user_id,
        full_name: user?.full_name || order.user?.full_name || null,
        product_type: order.product_type,
        amount: order.amount,
        total_price: order.total_price,
        website: order.website,
        queued_at: Date.now(),
      };

      await redisOps.lpush(REDIS_KEYS.ORDER_QUEUE, queueData);

      logger.logOrder(order.order_number, "Order added to queue");

      return true;
    } catch (error) {
      logger.error("Error adding order to queue", {
        orderId: order.order_number,
        error: error.message,
      });
      return false;
    }
  }

  /**
   * Start processing queue
   */
  startProcessing() {
    if (this.isProcessing) {
      logger.debug("Order queue processing already started", {
        service: "order_queue",
      });
      return;
    }

    this.isProcessing = true;
    this.processQueue();
    this.startExpirationMonitor();

    logger.info("Order queue processing started", { service: "order_queue" });
  }

  /**
   * Stop processing queue
   */
  stopProcessing() {
    this.isProcessing = false;

    if (this.processingInterval) {
      clearTimeout(this.processingInterval);
    }
    this.stopExpirationMonitor();

    logger.info("Order queue processing stopped", { service: "order_queue" });
  }

  /**
   * Start background monitor to expire stuck processing orders
   */
  startExpirationMonitor() {
    if (this.expirationInterval) return;

    const intervalMs = Math.max(
      10000,
      Math.min(30000, TIMEOUTS.ORDER_EXECUTION_TIMEOUT * 500)
    );

    this.expirationInterval = setInterval(
      () => this.expireProcessingOrders(),
      intervalMs
    );
    this.expirationInterval.unref?.();

    logger.info("✅ Order processing expiration monitor started", {
      service: "order_queue",
    });
  }

  /**
   * Stop background expiration monitor
   */
  stopExpirationMonitor() {
    if (!this.expirationInterval) return;
    clearInterval(this.expirationInterval);
    this.expirationInterval = null;
    logger.info("✅ Order processing expiration monitor stopped", {
      service: "order_queue",
    });
  }

  /**
   * Expire processing orders that exceeded timeout
   */
  async expireProcessingOrders() {
    try {
      const { redisClient } = require("../../config/redis");
      const timeoutMs = TIMEOUTS.ORDER_EXECUTION_TIMEOUT * 1000;

      const keys = await new Promise((resolve, reject) => {
        const stream = redisClient.scanStream({
          match: `${REDIS_KEYS.ORDER_PROCESSING("*").replace("*", "")}*`,
          count: 200,
        });
        const found = [];
        stream.on("data", (batch) => found.push(...batch));
        stream.on("end", () => resolve(found));
        stream.on("error", reject);
      });

      if (!keys.length) return;

      const rawValues = await redisClient.mget(keys);
      const now = Date.now();

      const expiredOrderIds = rawValues
        .map((value, idx) => {
          if (!value) return null;
          try {
            const parsed = JSON.parse(value);
            const startedAt = parsed.startedAt || 0;
            const orderIdFromKey = String(keys[idx] || "").split(":").pop();
            if (!startedAt || now - startedAt <= timeoutMs) return null;
            return parsed.orderId || orderIdFromKey || null;
          } catch {
            return null;
          }
        })
        .filter(Boolean);

      for (const orderId of expiredOrderIds) {
        await orderProcessor.updateOrderStatus(orderId, {
          status: ORDER_STATUS.FAILED,
          message: "عدم پاسخ اکستنشن در زمان مقرر",
        });
      }
    } catch (error) {
      logger.error("Error expiring processing orders", {
        error: error.message,
      });
    }
  }

  /**
   * Process queue continuously
   */
  async processQueue() {
    if (!this.isProcessing) return;

    try {
      // Get next order from queue (blocking pop with 1 second timeout)
      const orderData = await redisOps.brpop(REDIS_KEYS.ORDER_QUEUE, 1);

      if (orderData) {
        await this.processOrder(orderData);
      }
    } catch (error) {
      logger.error("Error processing queue", { error: error.message });
    }

    // Continue processing
    if (this.isProcessing) {
      this.processingInterval = setTimeout(() => this.processQueue(), 100);
    }
  }

  /**
   * Process individual order
   */
  async processOrder(orderData) {
    try {
      const { order_id, user_id } = orderData;

      logger.logOrder(order_id, "Processing order from queue");

      // Get available extension
      const extensionId = await orderSocket.getAvailableExtension();

      if (!extensionId) {
        logger.warn("No available extension, re-queuing order", { order_id });
        // Re-queue the order
        await this.enqueue({ order_number: order_id, ...orderData });
        return;
      }

      // Fetch ALL pending orders for this user from database
      const Order = require("../../models/Order");
      const User = require("../../models/User");
      const { ORDER_STATUS } = require("../../config/constants");

      const pendingOrders = await Order.findAll({
        where: {
          user_id: user_id,
          status: ORDER_STATUS.PENDING,
        },
        include: [
          {
            model: User,
            as: "user",
            attributes: ["full_name"],
          },
        ],
        order: [["created_at", "ASC"]],
      });

      if (pendingOrders.length === 0) {
        logger.debug("No pending orders found for user", {
          service: "order_queue",
          user_id,
        });
        return;
      }

      // Send each pending order individually to the extension
      for (const order of pendingOrders) {
        // Mark order as processing before sending
        const updated = await orderProcessor.markOrderAsProcessing(
          order.order_number,
          extensionId
        );
        const payload = this.buildOrderPayload(updated, orderData);

        const sent = await orderSocket.sendOrderExecution(extensionId, payload);

        if (!sent) {
          logger.error("Failed to send order to extension", {
            user_id,
            extensionId,
            order: order.order_number,
          });
          // Re-queue the specific order for retry
          await this.enqueue({ order_number: order.order_number, ...orderData });
        } else {
          logger.logOrder(order.order_number, "Sent to extension", { extensionId });
        }
      }
    } catch (error) {
      logger.error("Error processing order", {
        orderId: orderData?.order_id,
        error: error.message,
      });
    }
  }

  /**
   * Get queue length
   */
  async getQueueLength() {
    try {
      const { redisClient } = require("../../config/redis");
      const length = await redisClient.llen(REDIS_KEYS.ORDER_QUEUE);
      return length;
    } catch (error) {
      logger.error("Error getting queue length", { error: error.message });
      return 0;
    }
  }

  /**
   * Get paginated queue items (latest first)
   * NOTE: we store queue with LPUSH, so index 0 is the most recently queued order.
   */
  async getQueueItems(options = {}) {
    try {
      const { redisClient } = require("../../config/redis");
      const page = Math.max(parseInt(options.page, 10) || 1, 1);
      const limit = Math.min(Math.max(parseInt(options.limit, 10) || 50, 1), 100);

      const total = await this.getQueueLength();
      const start = (page - 1) * limit;
      const end = start + limit - 1;
      const rawItems = total > 0 ? await redisClient.lrange(REDIS_KEYS.ORDER_QUEUE, start, end) : [];
      const items = rawItems
        .map((value) => {
          try {
            return JSON.parse(value);
          } catch {
            return null;
          }
        })
        .filter(Boolean);

      return {
        items,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      };
    } catch (error) {
      logger.error("Error getting queue items", { error: error.message });
      return {
        items: [],
        pagination: {
          page: 1,
          limit: 50,
          total: 0,
          totalPages: 1,
        },
      };
    }
  }

  /**
   * Get orders currently in processing (cached in Redis)
   * Keys: order:processing:<orderId>
   */
  async getProcessingItems(options = {}) {
    try {
      const { redisClient } = require("../../config/redis");
      const { Op } = require("sequelize");
      const Order = require("../../models/Order");
      const User = require("../../models/User");

      const page = Math.max(parseInt(options.page, 10) || 1, 1);
      const limit = Math.min(Math.max(parseInt(options.limit, 10) || 50, 1), 100);

      const keys = await new Promise((resolve, reject) => {
        const stream = redisClient.scanStream({
          match: `${REDIS_KEYS.ORDER_PROCESSING("*").replace("*", "")}*`,
          count: 200,
        });
        const found = [];
        stream.on("data", (batch) => found.push(...batch));
        stream.on("end", () => resolve(found));
        stream.on("error", reject);
      });

      if (!keys.length) {
        return {
          items: [],
          pagination: { page: 1, limit, total: 0, totalPages: 1 },
        };
      }

      const rawValues = await redisClient.mget(keys);
      const processing = rawValues
        .map((value, idx) => {
          if (!value) return null;
          try {
            const parsed = JSON.parse(value);
            const orderIdFromKey = String(keys[idx] || "").split(":").pop();
            return {
              key: keys[idx],
              orderId: parsed.orderId || orderIdFromKey,
              extensionId: parsed.extensionId,
              startedAt: parsed.startedAt,
            };
          } catch {
            return null;
          }
        })
        .filter(Boolean);

      const orderIds = processing
        .map((p) => p.orderId)
        .filter(Boolean);

      const orders = await Order.findAll({
        where: { order_number: { [Op.in]: orderIds } },
        include: [
          {
            model: User,
            as: "user",
            attributes: ["full_name"],
          },
        ],
        order: [["processing_started_at", "ASC"]],
      });

      const orderMap = new Map(
        orders.map((order) => [order.order_number, order])
      );

      const items = processing
        .map((p) => {
          const order = orderMap.get(p.orderId);
          if (!order) return null;
          return {
            order_id: order.order_number,
            user_id: order.user_id,
            full_name: order.user?.full_name || null,
            product_type: order.product_type,
            amount: order.amount,
            total_price: order.total_price,
            website: order.website,
            extensionId: p.extensionId,
            startedAt: p.startedAt,
          };
        })
        .filter(Boolean)
        .sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0));

      const total = items.length;
      const totalPages = Math.max(1, Math.ceil(total / limit));
      const safePage = Math.min(page, totalPages);
      const start = (safePage - 1) * limit;
      const end = start + limit;

      return {
        items: items.slice(start, end),
        pagination: {
          page: safePage,
          limit,
          total,
          totalPages,
        },
      };
    } catch (error) {
      logger.error("Error getting processing items", { error: error.message });
      return {
        items: [],
        pagination: {
          page: 1,
          limit: 50,
          total: 0,
          totalPages: 1,
        },
      };
    }
  }

  /**
   * Clear queue
   */
  async clearQueue() {
    try {
      await redisOps.del(REDIS_KEYS.ORDER_QUEUE);
      logger.info("Order queue cleared", { service: "order_queue" });
      return true;
    } catch (error) {
      logger.error("Error clearing queue", { error: error.message });
      return false;
    }
  }

  /**
   * Get queue status
   */
  async getQueueStatus() {
    try {
      const queueLength = await this.getQueueLength();
      const activeExtensions = orderSocket.getActiveConnectionsCount();

      return {
        isProcessing: this.isProcessing,
        queueLength,
        activeExtensions,
      };
    } catch (error) {
      logger.error("Error getting queue status", { error: error.message });
      return {
        isProcessing: false,
        queueLength: 0,
        activeExtensions: 0,
      };
    }
  }
}

module.exports = new OrderQueueService();
