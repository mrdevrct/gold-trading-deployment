const {
  ORDER_STATUS,
  PAYMENT_STATUS,
  TIMEOUTS,
  WS_EVENTS,
} = require("../../config/constants");
const { redisOps, REDIS_KEYS } = require("../../config/redis");
const logger = require("../../utils/logger");
const { generateOrderNumber } = require("../../utils/helpers");
const notificationSocket = require("../websocket/notificationSocket");

class OrderProcessorService {
  /**
   * Create new order
   */
  async createOrder(orderData, user) {
    try {
      const Order = require("../../models/Order");

      // Generate unique order number
      const orderNumber = generateOrderNumber();

      // Create order object
      const order = await Order.create({
        order_number: orderNumber,
        user_id: user.id,
        product_type: orderData.product_type,
        amount: orderData.amount,
        price_snapshot: orderData.price_snapshot,
        total_price: orderData.total_price,
        base_price: orderData.base_price,
        system_fee: orderData.system_fee,
        user_fee: orderData.user_fee,
        vip_discount: orderData.vip_discount,
        website: orderData.website || null,
        status: ORDER_STATUS.PENDING,
        payment_status: orderData.payment_status || PAYMENT_STATUS.PENDING,
        metadata: orderData.metadata || {},
      });

      logger.logOrder(order.order_number, "Order created", {
        userId: user.id,
        productType: orderData.product_type,
        amount: orderData.amount,
      });

      // Fire WS event for order_created (best-effort)
      try {
        await notificationSocket.notifyOrderCreated(user.id, {
          order_id: order.order_number,
          status: order.status,
          payment_status: order.payment_status,
          amount: order.amount,
          product_type: order.product_type,
          total_price: order.total_price,
          created_at: order.created_at,
        });
      } catch (wsError) {
        logger.warn("Failed to notify order_created", { error: wsError.message });
      }

      try {
        notificationSocket.notifyAdminsOrderCreated({
          order_id: order.order_number,
          status: order.status,
          payment_status: order.payment_status,
          user_id: order.user_id,
          created_at: order.created_at,
        });
      } catch (wsError) {
        logger.warn("Failed to notify admin order_created", {
          error: wsError.message,
        });
      }

      return order;
    } catch (error) {
      logger.error("Error creating order", {
        userId: user.id,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Update order status
   */
  /**
   * Update order status
   */
  async updateOrderStatus(orderId, updateData) {
    const lockKey = `lock:order:${orderId}`;
    let lockAcquired = false;
    let retries = 0;
    const maxRetries = 10;

    while (!lockAcquired && retries < maxRetries) {
      lockAcquired = await redisOps.acquireLock(lockKey, 5000);
      if (!lockAcquired) {
        retries++;
        await new Promise((resolve) => setTimeout(resolve, 200)); // Wait 200ms
      }
    }

    if (!lockAcquired) {
      logger.warn(
        `Could not acquire lock for order ${orderId} after ${maxRetries} retries`
      );
      throw new Error("Order is currently being processed, please try again");
    }

    const { sequelize } = require("../../config/database");
    const transaction = await sequelize.transaction();

    try {
      const Order = require("../../models/Order");

      const order = await Order.findOne({
        where: { order_number: orderId },
        transaction,
      });

      if (!order) {
        throw new Error("Order not found");
      }

      // Update fields
      if (updateData.status) order.status = updateData.status;
      if (updateData.payment_status)
        order.payment_status = updateData.payment_status;
      if (updateData.message) order.message = updateData.message;
      if (updateData.result) order.result = updateData.result;
      if (updateData.updated_by_extension)
        order.processed_by_extension = updateData.updated_by_extension;

      // Set completed/failed timestamp
      if (updateData.status === ORDER_STATUS.COMPLETED) {
        order.completed_at = new Date();
      } else if (updateData.status === ORDER_STATUS.FAILED) {
        order.failed_at = new Date();
      }

      await order.save({ transaction });

      await transaction.commit();

      logger.logOrder(orderId, "Order status updated", {
        status: order.status,
        paymentStatus: order.payment_status,
      });

      // Send notification to user via WebSocket (fire and forget)
      // Create persistent notification after commit (best-effort, separate tx)
      try {
        const Notification = require("../../models/Notification");
        const { ORDER_STATUS_MESSAGES } = require("../../config/constants");
        const statusLabel = ORDER_STATUS_MESSAGES[order.status] || order.status;
        const notification = await Notification.create({
          user_id: order.user_id,
          type: "ORDER_STATUS",
          title: "Order Update",
          message: `وضعیت سفارش #${orderId}: ${statusLabel}`,
          data: {
            order_id: orderId,
            status: order.status,
            payment_status: order.payment_status,
            message: updateData.message,
          },
        });

        this.notifyOrderUpdate(notification).catch((err) =>
          logger.error("Failed to send WS notification", err)
        );
      } catch (notifError) {
        logger.warn("Notification creation skipped", {
          orderId,
          reason: notifError.message,
        });

        // Fallback WS push حتی اگر جدول notifications نباشد
        try {
          await notificationSocket.sendNotification(order.user_id, {
            type: WS_EVENTS.ORDER_UPDATED,
            event: "order_updated",
            data: {
              order_id: orderId,
              status: order.status,
              payment_status: order.payment_status,
              message: updateData.message,
              result: updateData.result || order.result || null,
            },
            timestamp: Date.now(),
          });
        } catch (wsErr) {
          logger.error("Failed to push WS order_updated fallback", {
            orderId,
            error: wsErr.message,
          });
        }
      }

      // Remove from processing queue
      await this.removeFromProcessingQueue(orderId);

      try {
        notificationSocket.notifyAdminsOrderUpdate({
          order_id: orderId,
          status: order.status,
          payment_status: order.payment_status,
          message: updateData.message,
          updated_at: order.updated_at,
        });
      } catch (wsError) {
        logger.warn("Failed to notify admin order_updated", {
          orderId,
          error: wsError.message,
        });
      }

      return order;
    } catch (error) {
      await transaction.rollback();
      logger.error("Error updating order status", {
        orderId,
        error: error.message,
      });
      throw error;
    } finally {
      await redisOps.releaseLock(lockKey);
    }
  }

  /**
   * Get order by ID
   */
  async getOrder(orderId) {
    try {
      const Order = require("../../models/Order");

      const order = await Order.findOne({
        where: { order_number: orderId },
        include: [
          {
            association: "user",
            attributes: { exclude: ["password"] },
          },
        ],
      });

      return order;
    } catch (error) {
      logger.error("Error getting order", {
        orderId,
        error: error.message,
      });
      return null;
    }
  }

  /**
   * Get user orders with pagination
   */
  async getUserOrders(userId, options = {}) {
    try {
      const Order = require("../../models/Order");
      const { page = 1, limit = 20, status } = options;

      const where = { user_id: userId };
      if (status) {
        where.status = status;
      }

      const offset = (page - 1) * limit;

      const { count, rows } = await Order.findAndCountAll({
        where,
        limit,
        offset,
        order: [["created_at", "DESC"]],
      });

      return {
        orders: rows,
        pagination: {
          page,
          limit,
          total: count,
          totalPages: Math.ceil(count / limit),
        },
      };
    } catch (error) {
      logger.error("Error getting user orders", {
        userId,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Get all orders (admin)
   */
  async getAllOrders(options = {}) {
    try {
      const Order = require("../../models/Order");
      const { page = 1, limit = 20, status, startDate, endDate } = options;

      const where = {};

      if (status) {
        where.status = status;
      }

      if (startDate && endDate) {
        where.created_at = {
          [require("sequelize").Op.between]: [
            new Date(startDate),
            new Date(endDate),
          ],
        };
      }

      const offset = (page - 1) * limit;

      const { count, rows } = await Order.findAndCountAll({
        where,
        limit,
        offset,
        order: [["created_at", "DESC"]],
        include: ["user"],
      });

      return {
        orders: rows,
        pagination: {
          page,
          limit,
          total: count,
          totalPages: Math.ceil(count / limit),
        },
      };
    } catch (error) {
      logger.error("Error getting all orders", {
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Cancel order
   */
  async cancelOrder(orderId, userId, reason = null) {
    try {
      const Order = require("../../models/Order");

      const order = await Order.findOne({
        where: {
          order_number: orderId,
          user_id: userId,
        },
      });

      if (!order) {
        throw new Error("Order not found");
      }

      // Only allow cancellation of pending orders
      if (order.status !== ORDER_STATUS.PENDING) {
        throw new Error("Cannot cancel order in current status");
      }

      order.status = ORDER_STATUS.CANCELLED;
      order.message = reason || "لغو شده توسط کاربر";
      await order.save();

      logger.logOrder(orderId, "Order cancelled", { userId, reason });

      // Remove from queue
      await this.removeFromProcessingQueue(orderId);

      return order;
    } catch (error) {
      logger.error("Error cancelling order", {
        orderId,
        userId,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Mark order as processing
   */
  async markOrderAsProcessing(orderId, extensionId) {
    try {
      const order = await this.getOrder(orderId);

      if (!order) {
        throw new Error("Order not found");
      }

      order.status = ORDER_STATUS.PROCESSING;
      order.processed_by_extension = extensionId;
      order.processing_started_at = new Date();
      await order.save();

      // Store in processing cache
      const key = REDIS_KEYS.ORDER_PROCESSING(orderId);
      await redisOps.setex(key, TIMEOUTS.ORDER_EXECUTION_TIMEOUT, {
        orderId,
        extensionId,
        startedAt: Date.now(),
      });

      logger.logOrder(orderId, "Order marked as processing", { extensionId });

      return order;
    } catch (error) {
      logger.error("Error marking order as processing", {
        orderId,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Check if order is expired
   */
  async checkOrderExpiration(orderId) {
    try {
      const key = REDIS_KEYS.ORDER_PROCESSING(orderId);
      const processingData = await redisOps.get(key);

      if (!processingData) {
        return false;
      }

      const now = Date.now();
      const elapsed = (now - processingData.startedAt) / 1000;

      if (elapsed > TIMEOUTS.ORDER_EXECUTION_TIMEOUT) {
        // Order expired
        await this.updateOrderStatus(orderId, {
          status: ORDER_STATUS.EXPIRED,
          message: "سفارش منقضی شده است",
        });

        return true;
      }

      return false;
    } catch (error) {
      logger.error("Error checking order expiration", {
        orderId,
        error: error.message,
      });
      return false;
    }
  }

  /**
   * Remove from processing queue
   */
  async removeFromProcessingQueue(orderId) {
    try {
      const key = REDIS_KEYS.ORDER_PROCESSING(orderId);
      await redisOps.del(key);
    } catch (error) {
      logger.error("Error removing from processing queue", {
        orderId,
        error: error.message,
      });
    }
  }

  /**
   * Notify user about order update
   */
  async notifyOrderUpdate(notification) {
    try {
      const notificationSocket = require("../websocket/notificationSocket");
      // notification is now a Notification model instance
      await notificationSocket.notifyOrderUpdate(
        notification.user_id,
        notification
      );
    } catch (error) {
      logger.error("Error notifying order update", {
        error: error.message,
      });
    }
  }

  /**
   * Get order statistics for user
   */
  async getUserOrderStats(userId) {
    try {
      const Order = require("../../models/Order");
      const { Op } = require("sequelize");

      const stats = await Order.findOne({
        where: { user_id: userId },
        attributes: [
          [
            require("sequelize").fn("COUNT", require("sequelize").col("id")),
            "total_orders",
          ],
          [
            require("sequelize").fn(
              "SUM",
              require("sequelize").col("total_price")
            ),
            "total_volume",
          ],
          [
            require("sequelize").fn(
              "AVG",
              require("sequelize").col("total_price")
            ),
            "average_order",
          ],
        ],
        raw: true,
      });

      const completedOrders = await Order.count({
        where: {
          user_id: userId,
          status: ORDER_STATUS.COMPLETED,
        },
      });

      return {
        total_orders: parseInt(stats.total_orders) || 0,
        total_volume: parseFloat(stats.total_volume) || 0,
        average_order: parseFloat(stats.average_order) || 0,
        completed_orders: completedOrders,
      };
    } catch (error) {
      logger.error("Error getting user order stats", {
        userId,
        error: error.message,
      });
      return {
        total_orders: 0,
        total_volume: 0,
        average_order: 0,
        completed_orders: 0,
      };
    }
  }

  /**
   * Get system-wide order statistics (admin)
   */
  async getSystemOrderStats(startDate = null, endDate = null) {
    try {
      const Order = require("../../models/Order");
      const { Op } = require("sequelize");

      const where = {};

      if (startDate && endDate) {
        where.created_at = {
          [Op.between]: [new Date(startDate), new Date(endDate)],
        };
      }

      const totalOrders = await Order.count({ where });

      const statusCounts = await Order.findAll({
        where,
        attributes: [
          "status",
          [
            require("sequelize").fn("COUNT", require("sequelize").col("id")),
            "count",
          ],
        ],
        group: ["status"],
        raw: true,
      });

      const volumeStats = await Order.findOne({
        where: {
          ...where,
          status: ORDER_STATUS.COMPLETED,
        },
        attributes: [
          [
            require("sequelize").fn(
              "SUM",
              require("sequelize").col("total_price")
            ),
            "total_volume",
          ],
          [
            require("sequelize").fn(
              "AVG",
              require("sequelize").col("total_price")
            ),
            "average_order",
          ],
        ],
        raw: true,
      });

      return {
        total_orders: totalOrders,
        status_breakdown: statusCounts.reduce((acc, item) => {
          acc[item.status] = parseInt(item.count);
          return acc;
        }, {}),
        total_volume: parseFloat(volumeStats.total_volume) || 0,
        average_order: parseFloat(volumeStats.average_order) || 0,
      };
    } catch (error) {
      logger.error("Error getting system order stats", {
        error: error.message,
      });
      throw error;
    }
  }
}

module.exports = new OrderProcessorService();
