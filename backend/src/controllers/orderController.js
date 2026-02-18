const orderProcessor = require("../services/order/orderProcessor");
const orderQueue = require("../services/order/orderQueue");
const orderValidator = require("../services/order/orderValidator");
const priceCalculator = require("../services/pricing/priceCalculator");
const priceCache = require("../services/pricing/priceCache");
const vipManager = require("../services/vip/vipManager");
const paymentService = require("../services/payment/paymentService");
const { User, SystemSetting } = require("../models");
const { successResponse, errorResponse } = require("../utils/helpers");
const {
  RESPONSE_CODES,
  ERROR_MESSAGES,
  ORDER_STATUS,
  PAYMENT_STATUS,
  PAYMENT_METHODS,
} = require("../config/constants");
const logger = require("../utils/logger");

class OrderController {
  /**
   * Create new order
   * POST /api/orders
   */
  async createOrder(req, res) {
    try {
      const {
        product_type,
        amount,
        price_snapshot,
        website,
        payment_reference,
      } = req.body;
      const normalizedAmount = Number(amount);

      const user = await User.findByPk(req.user.id);
      const systemSettings = await SystemSetting.getMultiple([
        "system_fee",
        "tax_percent",
      ]);

      // Enforce per-product trading flag (and price availability) server-side.
      // This prevents bypassing the frontend UI toggles.
      const currentPrice = await priceCache.getPrice(product_type);
      if (!currentPrice) {
        return res
          .status(RESPONSE_CODES.BAD_REQUEST)
          .json(errorResponse(ERROR_MESSAGES.PRICE_NOT_AVAILABLE));
      }
      if (currentPrice.isAvailable === false) {
        return res
          .status(RESPONSE_CODES.BAD_REQUEST)
          .json(errorResponse("ترید این محصول موقتاً غیرفعال است"));
      }

      // Acquire order creation lock to prevent rapid duplicates
      const lockAcquired = await paymentService.acquireOrderLock(user.id);
      if (!lockAcquired) {
        return res
          .status(RESPONSE_CODES.CONFLICT)
          .json(errorResponse("لطفاً چند لحظه دیگر تلاش کنید"));
      }

      let paymentLocked = false;
      let orderCreated = false;

      try {
        const isSuperAdmin = typeof user.isSuperAdmin === "function" && user.isSuperAdmin();
        const isOfflineReference =
          typeof payment_reference === "string" &&
          payment_reference.toLowerCase() === "offline";
        const skipPaymentLock = isSuperAdmin || isOfflineReference;

        // Calculate final price
        const priceCalculation = await priceCalculator.calculateOrderPrice(
          product_type,
          normalizedAmount,
          user,
          {
            ...systemSettings,
            tax_percent: systemSettings.tax_percent,
          }
        );

        // Verify payment reference (prevent reuse)
        if (!skipPaymentLock) {
          const paymentCheck =
            await paymentService.verifyAndLockPaymentReference(
              payment_reference,
              priceCalculation.totalPrice,
              user.id
            );

          if (!paymentCheck.valid) {
            return res
              .status(RESPONSE_CODES.BAD_REQUEST)
              .json(errorResponse(paymentCheck.message));
          }
          paymentLocked = true;
        }

        // Validate order
        const validation = await orderValidator.validateOrderCreation(
          {
            product_type,
            amount: normalizedAmount,
            price_snapshot: priceCalculation.finalPricePerUnit,
            total_price: priceCalculation.totalPrice,
          },
          user
        );

        if (!validation.valid) {
          return res
            .status(RESPONSE_CODES.BAD_REQUEST)
            .json(
              errorResponse(ERROR_MESSAGES.VALIDATION_ERROR, validation.errors)
            );
        }

        // Create order
        const order = await orderProcessor.createOrder(
          {
            product_type,
            amount: normalizedAmount,
            price_snapshot: priceCalculation.finalPricePerUnit,
            total_price: priceCalculation.totalPrice,
            base_price: priceCalculation.basePrice,
            system_fee: priceCalculation.systemFee,
            user_fee: priceCalculation.userFee,
            vip_discount: priceCalculation.vipDiscount,
            website,
            metadata: {
              payment_reference,
              payment_method: PAYMENT_METHODS.OFFLINE,
            },
            payment_status: PAYMENT_STATUS.PAID,
          },
          user
        );
        orderCreated = true;

        // Add to queue
        const enqueued = await orderQueue.enqueue(order, user);
        let dispatched = false;
        if (!enqueued) {
          // Redis might be unavailable; try best-effort direct dispatch.
          dispatched = await orderQueue.dispatchNow(order, user);
          logger.warn("Order queue enqueue failed; attempted direct dispatch", {
            orderId: order.order_number,
            enqueued,
            dispatched,
          });
        }

        logger.logOrder(order.order_number, "Order created", {
          userId: user.id,
          productType: product_type,
          enqueued,
          dispatched,
        });

        return res
          .status(RESPONSE_CODES.CREATED)
          .json(
            successResponse(
              order,
              enqueued || dispatched
                ? "سفارش با موفقیت ثبت شد"
                : "سفارش ثبت شد ولی ارسال به اکستنشن/صف با مشکل مواجه شد"
            )
          );
      } finally {
        await paymentService.releaseOrderLock(user.id);
        if (paymentLocked && !orderCreated) {
          await paymentService.releasePaymentReference(payment_reference);
        }
      }
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get user's orders
   * GET /api/orders
   */
  async getUserOrders(req, res) {
    try {
      const { page = 1, limit = 20, status } = req.query;

      const result = await orderProcessor.getUserOrders(req.user.id, {
        page: parseInt(page),
        limit: parseInt(limit),
        status,
      });

      return res.json(successResponse(result));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get specific order
   * GET /api/orders/:orderId
   */
  async getOrder(req, res) {
    try {
      const { orderId } = req.params;

      const order = await orderProcessor.getOrder(orderId);

      if (!order) {
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse(ERROR_MESSAGES.ORDER_NOT_FOUND));
      }

      // Check if order belongs to user
      if (order.user_id !== req.user.id && !req.user.isAdmin) {
        return res
          .status(RESPONSE_CODES.FORBIDDEN)
          .json(errorResponse("دسترسی به این سفارش ممنوع است"));
      }

      // Sanitize user info if included
      const data = order.toJSON();
      if (data.user) {
        delete data.user.password;
      }

      return res.json(successResponse(data));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Cancel order
   * PUT /api/orders/:orderId/cancel
   */
  async cancelOrder(req, res) {
    try {
      const { orderId } = req.params;
      const { reason } = req.body;

      const order = await orderProcessor.getOrder(orderId);

      if (!order) {
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse(ERROR_MESSAGES.ORDER_NOT_FOUND));
      }

      // Validate cancellation
      const validation = orderValidator.validateOrderCancellation(
        order,
        req.user
      );

      if (!validation.valid) {
        return res
          .status(RESPONSE_CODES.BAD_REQUEST)
          .json(
            errorResponse(ERROR_MESSAGES.VALIDATION_ERROR, validation.errors)
          );
      }

      // Cancel order
      const cancelledOrder = await orderProcessor.cancelOrder(
        orderId,
        req.user.id,
        reason
      );

      return res.json(successResponse(cancelledOrder, "سفارش لغو شد"));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(error.message || ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get order status
   * GET /api/orders/:orderId/status
   */
  async getOrderStatus(req, res) {
    try {
      const { orderId } = req.params;

      const order = await orderProcessor.getOrder(orderId);

      if (!order) {
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse(ERROR_MESSAGES.ORDER_NOT_FOUND));
      }

      // Check ownership
      if (order.user_id !== req.user.id && !req.user.isAdmin) {
        return res
          .status(RESPONSE_CODES.FORBIDDEN)
          .json(errorResponse("دسترسی ممنوع"));
      }

      return res.json(
        successResponse({
          order_number: order.order_number,
          status: order.status,
          payment_status: order.payment_status,
          message: order.message,
          created_at: order.created_at,
          updated_at: order.updated_at,
        })
      );
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get user statistics
   * GET /api/orders/stats/summary
   */
  async getUserStats(req, res) {
    try {
      const stats = await orderProcessor.getUserOrderStats(req.user.id);

      return res.json(successResponse(stats));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }
}

module.exports = new OrderController();
