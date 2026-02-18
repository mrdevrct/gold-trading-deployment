const orderProcessor = require("../services/order/orderProcessor");
const vipManager = require("../services/vip/vipManager");
const statementService = require("../services/statement/statementService");
const { User, Notification } = require("../models");
const { successResponse, errorResponse } = require("../utils/helpers");
const { RESPONSE_CODES, ERROR_MESSAGES } = require("../config/constants");
const logger = require("../utils/logger");

class UserController {
  /**
   * Get user profile
   * GET /api/user/profile
   */
  async getProfile(req, res) {
    try {
      const user = await User.findByPk(req.user.id, {
        attributes: { exclude: ["password"] },
      });

      if (!user) {
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse("کاربر یافت نشد"));
      }

      return res.json(successResponse(user.toJSON()));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Update user profile
   * PUT /api/user/profile
   */
  async updateProfile(req, res) {
    try {
      const { full_name, phone } = req.body;

      const user = await User.findByPk(req.user.id);

      if (!user) {
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse("کاربر یافت نشد"));
      }

      if (full_name !== undefined) user.full_name = full_name;
      if (phone !== undefined) user.phone = phone;

      await user.save();

      logger.info("User profile updated", { userId: user.id });

      return res.json(
        successResponse(user.toJSON(), "پروفایل با موفقیت به‌روزرسانی شد")
      );
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get VIP status
   * GET /api/user/vip-status
   */
  async getVIPStatus(req, res) {
    try {
      const vipStatus = await vipManager.getUserVIPStatus(req.user.id);

      return res.json(successResponse(vipStatus));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get progress to next VIP tier
   * GET /api/user/vip-progress
   */
  async getVIPProgress(req, res) {
    try {
      const progress = await vipManager.getProgressToNextTier(req.user.id);

      return res.json(successResponse(progress));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get user statistics
   * GET /api/user/statistics
   */
  async getStatistics(req, res) {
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

  /**
   * Get purchase limits
   * GET /api/user/limits
   */
  async getPurchaseLimits(req, res) {
    try {
      const user = await User.findByPk(req.user.id);

      if (!user) {
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse("کاربر یافت نشد"));
      }

      return res.json(
        successResponse({
          daily_limit: user.daily_limit,
          transaction_limit: user.transaction_limit,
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
   * Get recent orders
   * GET /api/user/orders/recent
   */
  async getRecentOrders(req, res) {
    try {
      const result = await orderProcessor.getUserOrders(req.user.id, {
        page: 1,
        limit: 10,
      });

      return res.json(successResponse(result.orders));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get user notifications
   * GET /api/user/notifications
   */
  async getNotifications(req, res) {
    try {
      const notificationSocket = require("../services/websocket/notificationSocket");

      const notifications = await notificationSocket.getQueuedNotifications(
        req.user.id
      );

      const stored = await Notification.findAll({
        where: { user_id: req.user.id },
        order: [["created_at", "DESC"]],
        limit: 50,
      });

      const storedPlain = stored.map((n) => ({
        id: n.id,
        user_id: n.user_id,
        type: n.type,
        title: n.title,
        message: n.message,
        data: n.data,
        is_read: n.is_read,
        created_at: n.created_at,
      }));

      return res.json(successResponse([...notifications, ...storedPlain]));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Mark notification as read
   * PUT /api/user/notifications/:notificationId/read
   */
  async markNotificationAsRead(req, res) {
    try {
      const { notificationId } = req.params;

      const notification = await Notification.findOne({
        where: { id: notificationId, user_id: req.user.id },
      });

      if (!notification) {
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse("اعلان یافت نشد"));
      }

      notification.is_read = true;
      notification.read_at = new Date();
      await notification.save();

      return res.json(
        successResponse(null, "اعلان به عنوان خوانده شده علامت‌گذاری شد")
      );
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Delete notification
   * DELETE /api/user/notifications/:notificationId
   */
  async deleteNotification(req, res) {
    try {
      const { notificationId } = req.params;

      const deleted = await Notification.destroy({
        where: { id: notificationId, user_id: req.user.id },
      });

      if (deleted === 0) {
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse("اعلان یافت نشد"));
      }

      return res.json(successResponse(null, "اعلان حذف شد"));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get user activity log
   * GET /api/user/activity
   */
  async getActivityLog(req, res) {
    try {
      const { page = 1, limit = 20 } = req.query;

      // Placeholder response until activity storage is implemented
      return res.json(
        successResponse({
          activities: [],
          pagination: {
            page: parseInt(page, 10),
            limit: parseInt(limit, 10),
            total: 0,
            totalPages: 0,
          },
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
   * Get user account statement
   * GET /api/user/statement
   */
  async getStatement(req, res) {
    try {
      const {
        range = "7d",
        from,
        to,
        page = 1,
        pageSize = 50,
      } = req.query;

      const statement = await statementService.getUserStatement({
        userId: req.user.id,
        range,
        from,
        to,
        page: parseInt(page, 10),
        pageSize: parseInt(pageSize, 10),
      });

      return res.json(successResponse(statement));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }
}

module.exports = new UserController();
