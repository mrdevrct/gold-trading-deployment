const orderProcessor = require("../services/order/orderProcessor");
const orderQueue = require("../services/order/orderQueue");
const priceCache = require("../services/pricing/priceCache");
const tradingAvailabilityService = require("../services/pricing/tradingAvailabilityService");
const statementService = require("../services/statement/statementService");
const tradingStatusService = require("../services/trading/tradingStatusService");
const vipManager = require("../services/vip/vipManager");
const extensionManager = require("../services/extension/extensionManager");
const fs = require("fs");
const path = require("path");
const { User, Order, SystemSetting, VIPConfig, Price } = require("../models");
const { successResponse, errorResponse } = require("../utils/helpers");
const {
  RESPONSE_CODES,
  ERROR_MESSAGES,
  PRODUCT_TYPES,
  WS_EVENTS,
  DEFAULT_FEES,
  PURCHASE_LIMITS,
} = require("../config/constants");
const { redisOps, REDIS_KEYS } = require("../config/redis");
const { SECURITY_CONFIG } = require("../config/security");
const logger = require("../utils/logger");
const observability = require("../utils/observability");
const notificationSocket = require("../services/websocket/notificationSocket");
const { checkBan, banIdentifier, unbanIdentifier } = require("../middleware/rateLimiter");

// Broadcast a lightweight user update event over WebSocket
const broadcastUserUpdate = (user, meta = {}) => {
  if (!user) return;

  const ban = meta?.ban ?? null;
  const unban = meta?.unban ?? false;
  const bannedFlag = ban ? true : unban ? false : undefined;

  try {
    notificationSocket.broadcast({
      type: WS_EVENTS.USER_UPDATED,
      event: WS_EVENTS.USER_UPDATED,
      data: {
        userId: user.id,
        id: user.id,
        username: user.username,
        full_name: user.full_name,
        fullName: user.full_name,
        phone: user.phone,
        role: user.role,
        is_active: user.is_active,
        is_verified: user.is_verified,
        daily_limit: user.daily_limit,
        transaction_limit: user.transaction_limit,
        updatedBy: meta.adminId || null,
        source: meta.source || "admin",
        ...(bannedFlag !== undefined
          ? {
              is_banned: bannedFlag,
              ban_reason: ban?.reason || null,
              ban_until: ban?.until || null,
            }
          : {}),
      },
      timestamp: Date.now(),
    });
  } catch (error) {
    logger.error("Failed to broadcast user_updated", {
      error: error.message,
      userId: user.id,
    });
  }
};

class AdminController {
  /**
   * Get all orders with filters
   * GET /api/admin/orders
   */
  async getAllOrders(req, res) {
    try {
      const { page = 1, limit = 20, status, startDate, endDate } = req.query;

      const result = await orderProcessor.getAllOrders({
        page: parseInt(page),
        limit: parseInt(limit),
        status,
        startDate,
        endDate,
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
   * Get order details
   * GET /api/admin/orders/:orderId
   */
  async getOrderDetails(req, res) {
    try {
      const { orderId } = req.params;

      const order = await orderProcessor.getOrder(orderId);

      if (!order) {
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse(ERROR_MESSAGES.ORDER_NOT_FOUND));
      }

      return res.json(successResponse(order));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get all users
   * GET /api/admin/users
   */
  async getAllUsers(req, res) {
    try {
      const { page = 1, limit = 20, role, vip_tier } = req.query;
      const { Op } = require("sequelize");

      const where = {};
      if (role) where.role = role;
      if (vip_tier) where.vip_tier = vip_tier;
      // Don't include the requesting admin themselves
      where.id = { [Op.ne]: req.user.id };

      const offset = (parseInt(page) - 1) * parseInt(limit);

      const { count, rows } = await User.findAndCountAll({
        where,
        limit: parseInt(limit),
        offset,
        order: [["created_at", "DESC"]],
        attributes: { exclude: ["password"] },
      });

      const usersWithBan = await Promise.all(
        rows.map(async (user) => {
          const ban = await checkBan(`user:${user.id}`);
          return {
            ...user.toJSON(),
            is_banned: Boolean(ban),
            ban_reason: ban?.reason || null,
            ban_until: ban?.until || null,
          };
        })
      );

      return res.json(
        successResponse({
          users: usersWithBan,
          pagination: {
            page: parseInt(page),
            limit: parseInt(limit),
            total: count,
            totalPages: Math.ceil(count / parseInt(limit)),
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
   * Monitoring dashboard (super admin only)
   * GET /api/admin/monitoring
   */
  async getMonitoringDashboard(req, res) {
    try {
      const {
        ORDER_STATUS,
        USER_ROLES,
      } = require("../config/constants");
      const { Op } = require("sequelize");

      const safe = async (fn, fallback) => {
        try {
          return await fn();
        } catch (error) {
          logger.logError(error, req, { scope: "monitoring" });
          return fallback;
        }
      };

      const [
        totalUsers,
        activeUsers,
        vipUsers,
        adminUsers,
        verifiedUsers,
        totalOrders,
        pendingOrders,
        processingOrders,
        completedOrders,
        failedOrders,
        cancelledOrders,
        queueLength,
        extensionsHealth,
        tradingStatus,
        recentOrders,
        recentUsers,
      ] = await Promise.all([
        safe(() => User.count(), 0),
        safe(() => User.count({ where: { is_active: true } }), 0),
        safe(() => User.count({ where: { role: USER_ROLES.VIP } }), 0),
        safe(
          () =>
            User.count({
              where: { role: { [Op.in]: [USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN] } },
            }),
          0
        ),
        safe(() => User.count({ where: { is_verified: true } }), 0),
        safe(() => Order.count(), 0),
        safe(() => Order.count({ where: { status: ORDER_STATUS.PENDING } }), 0),
        safe(() => Order.count({ where: { status: ORDER_STATUS.PROCESSING } }), 0),
        safe(() => Order.count({ where: { status: ORDER_STATUS.COMPLETED } }), 0),
        safe(() => Order.count({ where: { status: ORDER_STATUS.FAILED } }), 0),
        safe(() => Order.count({ where: { status: ORDER_STATUS.CANCELLED } }), 0),
        safe(() => (orderQueue.getQueueLength ? orderQueue.getQueueLength() : 0), 0),
        safe(() => extensionManager.getAllExtensionsHealth(), []),
        safe(() => tradingStatusService.getStatus(), tradingStatusService.defaultStatus()),
        safe(
          () =>
            Order.findAll({
              limit: 5,
              order: [["created_at", "DESC"]],
              include: [
                {
                  association: "user",
                  attributes: { exclude: ["password"] },
                },
              ],
            }),
          []
        ),
        safe(
          () =>
            User.findAll({
              limit: 5,
              order: [["created_at", "DESC"]],
              attributes: { exclude: ["password"] },
              // Hide super admin accounts (including the requester) from the recent users list
              where: {
                role: { [Op.ne]: USER_ROLES.SUPER_ADMIN },
              },
            }),
          []
        ),
      ]);

      const extAggregates = extensionsHealth.reduce(
        (acc, item) => {
          const status = item.health?.status || "offline";
          if (status === "online" || status === "active") acc.online += 1;
          else if (status === "stale") acc.stale += 1;
          else acc.offline += 1;
          return acc;
        },
        { online: 0, stale: 0, offline: 0 }
      );

      return res.json(
        successResponse({
          timestamp: new Date().toISOString(),
          trading: tradingStatus,
          users: {
            total: totalUsers,
            active: activeUsers,
            inactive: totalUsers - activeUsers,
            vip: vipUsers,
            admins: adminUsers,
            verified: verifiedUsers,
          },
          orders: {
            total: totalOrders,
            pending: pendingOrders,
            processing: processingOrders,
            completed: completedOrders,
            failed: failedOrders,
            cancelled: cancelledOrders,
          },
          queue: {
            pending: await queueLength,
          },
          extensions: {
            total: extensionsHealth.length,
            ...extAggregates,
            items: extensionsHealth,
          },
          observability: observability.getSnapshot(),
          recentOrders,
          recentUsers,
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
   * Get user details
   * GET /api/admin/users/:userId
   */
  async getUserDetails(req, res) {
    try {
      const { userId } = req.params;

      const user = await User.findByPk(userId, {
        attributes: { exclude: ["password"] },
      });

      if (!user) {
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse("کاربر یافت نشد"));
      }

      // Get user stats
      const stats = await orderProcessor.getUserOrderStats(userId);

      const ban = await checkBan(`user:${user.id}`);

      return res.json(
        successResponse({
          user: {
            ...user.toJSON(),
            is_banned: Boolean(ban),
            ban_reason: ban?.reason || null,
            ban_until: ban?.until || null,
          },
          stats,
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
   * Update user fee
   * PUT /api/admin/users/:userId/fee
   */
  async updateUserFee(req, res) {
    try {
      const { userId } = req.params;
      const { user_fee } = req.body;

      const user = await User.findByPk(userId);

      if (!user) {
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse("کاربر یافت نشد"));
      }

      user.user_fee = user_fee;
      await user.save();

      logger.info("User fee updated by admin", {
        adminId: req.user.id,
        userId,
        newFee: user_fee,
      });

      // Notify user via WebSocket (queued if offline)
      notificationSocket
        .sendNotification(user.id, {
          type: "user_fee_updated",
          data: { user_fee: user.user_fee },
          timestamp: Date.now(),
        })
        .catch((error) =>
          logger.warn("Failed to send user_fee_updated notification", {
            userId,
            error: error.message,
          })
        );

      return res.json(
        successResponse(user.toJSON(), "کارمزد کاربر با موفقیت به‌روزرسانی شد")
      );
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Update user purchase limits
   * PUT /api/admin/users/:userId/limits
   */
  async updateUserLimits(req, res) {
    try {
      const { userId } = req.params;
      const { daily_limit, transaction_limit } = req.body;

      const user = await User.findByPk(userId);

      if (!user) {
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse("کاربر یافت نشد"));
      }

      if (daily_limit !== undefined) user.daily_limit = daily_limit;
      if (transaction_limit !== undefined)
        user.transaction_limit = transaction_limit;

      await user.save();

      logger.info("User limits updated by admin", {
        adminId: req.user.id,
        userId,
        daily_limit,
        transaction_limit,
      });

      broadcastUserUpdate(user, { adminId: req.user.id, source: "limits" });

      return res.json(
        successResponse(user.toJSON(), "محدودیت‌های کاربر به‌روزرسانی شد")
      );
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Update user role (super admin only)
   * PUT /api/admin/users/:userId/role
   */
  async updateUserRole(req, res) {
    try {
      const { userId } = req.params;
      const { role } = req.body;

      const user = await User.findByPk(userId);

      if (!user) {
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse("کاربر یافت نشد"));
      }

      user.role = role;
      await user.save();

      logger.info("User role updated by super admin", {
        adminId: req.user.id,
        userId,
        newRole: role,
      });

      broadcastUserUpdate(user, { adminId: req.user.id, source: "role" });

      return res.json(
        successResponse(user.toJSON(), "نقش کاربر به‌روزرسانی شد")
      );
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Update user status (activate/deactivate)
   * PUT /api/admin/users/:userId/status
   */
  async updateUserStatus(req, res) {
    try {
      const { userId } = req.params;
      const { is_active } = req.body;

      const user = await User.findByPk(userId);

      if (!user) {
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse("کاربر یافت نشد"));
      }

      user.is_active = is_active;
      await user.save();

      logger.info("User status updated by admin", {
        adminId: req.user.id,
        userId,
        is_active,
      });

      broadcastUserUpdate(user, { adminId: req.user.id, source: "status" });

      return res.json(
        successResponse(
          user.toJSON(),
          is_active ? "کاربر فعال شد" : "کاربر غیرفعال شد"
        )
      );
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Ban user (super admin)
   * POST /api/admin/users/:userId/ban
   */
  async banUser(req, res) {
    try {
      // چک کردن اینکه آیا قابلیت بن کاربر فعال است یا نه
      if (!SECURITY_CONFIG.USER_BAN.ENABLED) {
        return res
          .status(RESPONSE_CODES.FORBIDDEN)
          .json(errorResponse("قابلیت بن/مسدود کردن کاربر غیرفعال است"));
      }

      const { userId } = req.params;
      const { reason, durationMinutes } = req.body || {};

      const user = await User.findByPk(userId);
      if (!user) {
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse("کاربر یافت نشد"));
      }

      const parsedDuration =
        durationMinutes === undefined || durationMinutes === null
          ? null
          : Number(durationMinutes);
      const durationSeconds =
        parsedDuration && Number.isFinite(parsedDuration) && parsedDuration > 0
          ? parsedDuration * 60
          : null;

      const ban = await banIdentifier(`user:${userId}`, {
        reason: reason || "ADMIN_BAN",
        durationSeconds,
      });

      logger.warn("User banned by super admin", {
        adminId: req.user.id,
        userId,
        reason: ban.reason,
        until: ban.until || null,
      });

      broadcastUserUpdate(user, { adminId: req.user.id, source: "ban", ban });

      return res.json(
        successResponse(
          {
            ...user.toJSON(),
            is_banned: true,
            ban_reason: ban.reason || null,
            ban_until: ban.until || null,
          },
          "کاربر بن شد"
        )
      );
    } catch (error) {
      logger.logError(error, req, { scope: "banUser" });
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Unban user (super admin)
   * POST /api/admin/users/:userId/unban
   */
  async unbanUser(req, res) {
    try {
      // چک کردن اینکه آیا قابلیت بن کاربر فعال است یا نه
      if (!SECURITY_CONFIG.USER_BAN.ENABLED) {
        return res
          .status(RESPONSE_CODES.FORBIDDEN)
          .json(errorResponse("قابلیت بن/مسدود کردن کاربر غیرفعال است"));
      }

      const { userId } = req.params;

      const user = await User.findByPk(userId);
      if (!user) {
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse("کاربر یافت نشد"));
      }

      await unbanIdentifier(`user:${userId}`);

      logger.info("User unbanned by super admin", {
        adminId: req.user.id,
        userId,
      });

      broadcastUserUpdate(user, {
        adminId: req.user.id,
        source: "unban",
        unban: true,
      });

      return res.json(
        successResponse(
          {
            ...user.toJSON(),
            is_banned: false,
            ban_reason: null,
            ban_until: null,
          },
          "بن کاربر برداشته شد"
        )
      );
    } catch (error) {
      logger.logError(error, req, { scope: "unbanUser" });
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get system settings
   * GET /api/admin/settings
   */
  async getSystemSettings(req, res) {
    try {
      const settings = await SystemSetting.findAll();

      const settingsObj = settings.reduce((acc, setting) => {
        acc[setting.key] = {
          value: setting.getParsedValue(),
          type: setting.type,
          description: setting.description,
        };
        return acc;
      }, {});

      const defaults = {
        system_fee: {
          value: DEFAULT_FEES.SYSTEM_FEE,
          type: "number",
          description: "کارمزد سیستم",
        },
        vip_discount: {
          value: DEFAULT_FEES.VIP_DISCOUNT,
          type: "number",
          description: "تخفیف VIP پایه",
        },
        tax_percent: {
          value: DEFAULT_FEES.TAX_PERCENT,
          type: "number",
          description: "درصد مالیات/کارمزد پایه",
        },
        default_daily_limit: {
          value: PURCHASE_LIMITS.DEFAULT_DAILY_LIMIT,
          type: "number",
          description: "محدودیت روزانه پیش‌فرض (تومان)",
        },
        user_ban_enabled: {
          value: SECURITY_CONFIG.USER_BAN.ENABLED,
          type: "boolean",
          description: "فعال بودن قابلیت بن/مسدود کردن کاربر (0=غیرفعال, 1=فعال)",
        },
        default_transaction_limit: {
          value: PURCHASE_LIMITS.DEFAULT_TRANSACTION_LIMIT,
          type: "number",
          description: "محدودیت مبلغ هر تراکنش پیش‌فرض (تومان)",
        },
      };

      Object.entries(defaults).forEach(([key, payload]) => {
        if (settingsObj[key] === undefined) {
          settingsObj[key] = payload;
        }
      });

      return res.json(successResponse(settingsObj));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Update system settings
   * PUT /api/admin/settings
   */
  async updateSystemSettings(req, res) {
    try {
      const {
        system_fee,
        vip_discount,
        tax_percent,
        default_daily_limit,
        default_transaction_limit,
        AUTO_CLOSE_ON_NO_EXTENSION,
        NO_EXTENSION_ALERT_COOLDOWN_MINUTES,
      } = req.body;

      if (system_fee !== undefined) {
        await SystemSetting.set(
          "system_fee",
          system_fee,
          "number",
          "کارمزد سیستم"
        );
      }

      if (vip_discount !== undefined) {
        await SystemSetting.set(
          "vip_discount",
          vip_discount,
          "number",
          "تخفیف VIP پایه"
        );
      }

      if (tax_percent !== undefined) {
        await SystemSetting.set(
          "tax_percent",
          tax_percent,
          "number",
          "درصد مالیات/کارمزد پایه"
        );
      }

      if (default_daily_limit !== undefined) {
        await SystemSetting.set(
          "default_daily_limit",
          default_daily_limit,
          "number",
          "محدودیت روزانه پیش‌فرض (تومان)"
        );
      }

      if (default_transaction_limit !== undefined) {
        await SystemSetting.set(
          "default_transaction_limit",
          default_transaction_limit,
          "number",
          "محدودیت مبلغ هر تراکنش پیش‌فرض (تومان)"
        );
      }

      if (AUTO_CLOSE_ON_NO_EXTENSION !== undefined) {
        await SystemSetting.set(
          "AUTO_CLOSE_ON_NO_EXTENSION",
          AUTO_CLOSE_ON_NO_EXTENSION,
          "boolean",
          "بستن خودکار معاملات در نبود اکستنشن سالم"
        );
      }

      if (NO_EXTENSION_ALERT_COOLDOWN_MINUTES !== undefined) {
        await SystemSetting.set(
          "NO_EXTENSION_ALERT_COOLDOWN_MINUTES",
          NO_EXTENSION_ALERT_COOLDOWN_MINUTES,
          "number",
          "فاصله تکرار هشدار نبود اکستنشن (دقیقه)"
        );
      }

      logger.info("System settings updated by admin", {
        adminId: req.user.id,
        system_fee,
        vip_discount,
        tax_percent,
        default_daily_limit,
        default_transaction_limit,
        AUTO_CLOSE_ON_NO_EXTENSION,
        NO_EXTENSION_ALERT_COOLDOWN_MINUTES,
      });

      return res.json(successResponse(null, "تنظیمات سیستم به‌روزرسانی شد"));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get all extensions
   * GET /api/admin/extensions
   */
  async getExtensions(req, res) {
    try {
      const extensions = await extensionManager.getActiveExtensions();

      return res.json(successResponse(extensions));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get extension details
   * GET /api/admin/extensions/:extId
   */
  async getExtensionDetails(req, res) {
    try {
      const { extId } = req.params;

      const extension = await extensionManager.getExtensionInfo(extId);

      if (!extension) {
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse(ERROR_MESSAGES.EXTENSION_NOT_FOUND));
      }

      return res.json(successResponse(extension));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get extension health
   * GET /api/admin/extensions/:extId/health
   */
  async getExtensionHealth(req, res) {
    try {
      const { extId } = req.params;

      const health = await extensionManager.getExtensionHealth(extId);

      return res.json(successResponse(health));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Unregister extension
   * DELETE /api/admin/extensions/:extId
   */
  async unregisterExtension(req, res) {
    try {
      const { extId } = req.params;

      await extensionManager.unregisterExtension(extId);

      logger.info("Extension unregistered by admin", {
        adminId: req.user.id,
        extId,
      });

      return res.json(successResponse(null, "اکستنشن با موفقیت حذف شد"));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get system statistics overview
   * GET /api/admin/stats/overview
   */
  async getSystemStats(req, res) {
    try {
      const { Op } = require("sequelize");

      // Total users
      const totalUsers = await User.count();

      // Active users (logged in last 30 days)
      const activeUsers = await User.count({
        where: {
          last_login_at: {
            [Op.gte]: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
          },
        },
      });

      // VIP users
      const vipUsers = await User.count({
        where: {
          vip_tier: { [Op.ne]: null },
        },
      });

      // Order stats
      const orderStats = await orderProcessor.getSystemOrderStats();

      // Extension stats
      const extensions = await extensionManager.getActiveExtensions();

      return res.json(
        successResponse({
          users: {
            total: totalUsers,
            active: activeUsers,
            vip: vipUsers,
          },
          orders: orderStats,
          extensions: {
            total: extensions.length,
            active: extensions.filter((e) => e.status === "active").length,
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
   * Get order statistics
   * GET /api/admin/stats/orders
   */
  async getOrderStats(req, res) {
    try {
      const { startDate, endDate } = req.query;

      const stats = await orderProcessor.getSystemOrderStats(
        startDate,
        endDate
      );

      return res.json(successResponse(stats));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get revenue statistics
   * GET /api/admin/stats/revenue
   */
  async getRevenueStats(req, res) {
    try {
      const { startDate, endDate } = req.query;
      const { Op } = require("sequelize");

      const where = {
        status: "completed",
      };

      if (startDate && endDate) {
        where.created_at = {
          [Op.between]: [new Date(startDate), new Date(endDate)],
        };
      }

      const revenue = await Order.findOne({
        where,
        attributes: [
          [
            require("sequelize").fn(
              "SUM",
              require("sequelize").col("system_fee")
            ),
            "total_system_fee",
          ],
          [
            require("sequelize").fn(
              "SUM",
              require("sequelize").col("user_fee")
            ),
            "total_user_fee",
          ],
          [
            require("sequelize").fn(
              "SUM",
              require("sequelize").col("total_price")
            ),
            "total_volume",
          ],
          [
            require("sequelize").fn("COUNT", require("sequelize").col("id")),
            "total_orders",
          ],
        ],
        raw: true,
      });

      return res.json(
        successResponse({
          total_system_fee: parseFloat(revenue.total_system_fee) || 0,
          total_user_fee: parseFloat(revenue.total_user_fee) || 0,
          total_revenue:
            (parseFloat(revenue.total_system_fee) || 0) +
            (parseFloat(revenue.total_user_fee) || 0),
          total_volume: parseFloat(revenue.total_volume) || 0,
          total_orders: parseInt(revenue.total_orders) || 0,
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
   * GET /api/admin/stats/users
   */
  async getUserStats(req, res) {
    try {
      const { Op } = require("sequelize");

      const totalUsers = await User.count();

      const newUsersThisMonth = await User.count({
        where: {
          created_at: {
            [Op.gte]: new Date(
              new Date().getFullYear(),
              new Date().getMonth(),
              1
            ),
          },
        },
      });

      const vipUsers = await User.count({
        where: {
          vip_tier: { [Op.ne]: null },
        },
      });

      return res.json(
        successResponse({
          total: totalUsers,
          new_this_month: newUsersThisMonth,
          vip: vipUsers,
          regular: totalUsers - vipUsers,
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
   * Get system logs (super admin only)
   * GET /api/admin/logs
   */
  async getSystemLogs(req, res) {
    try {
      const { page = 1, limit = 100, level } = req.query;
      const pageNumber = Math.max(parseInt(page, 10) || 1, 1);
      const pageSize = Math.min(Math.max(parseInt(limit, 10) || 100, 1), 500);
      const levelFilter = level ? String(level).toLowerCase() : null;

      const logFilePath = path.resolve(
        __dirname,
        "../../storage/logs/backend.log"
      );
      const parsedLogs = [];

      let content = "";
      try {
        content = await fs.promises.readFile(logFilePath, "utf8");
      } catch (readError) {
        if (readError.code !== "ENOENT") {
          throw readError;
        }
      }

      const lines = content.split("\n").filter(Boolean);

      lines.forEach((line, index) => {
        try {
          const parsed = JSON.parse(line);
          const level = String(parsed.level || "INFO").toLowerCase();
          if (levelFilter && levelFilter !== level) return;

          parsedLogs.push({
            id: `${index + 1}-${parsed.timestamp || Date.now()}-${level}`,
            level,
            message: parsed.event || "LOG_EVENT",
            timestamp: parsed.timestamp || new Date().toISOString(),
            meta: parsed,
          });
        } catch (_) {
          // Backward compatibility for older plain-text laravel style lines.
          const legacyRegex =
            /^\[(.+?)\]\s+local\.(ERROR|WARN|INFO|DEBUG):\s(.+?)(?:\s(\{.*\}))?$/;
          const matched = line.match(legacyRegex);
          if (!matched) return;

          const [, tsRaw, levelRaw, message, metaRaw] = matched;
          const level = levelRaw.toLowerCase();
          if (levelFilter && levelFilter !== level) return;

          let meta = {};
          if (metaRaw) {
            try {
              meta = JSON.parse(metaRaw);
            } catch (_) {
              meta = {};
            }
          }

          parsedLogs.push({
            id: `${index + 1}-${tsRaw}-${level}`,
            level,
            message,
            timestamp: new Date(tsRaw.replace(" ", "T")).toISOString(),
            meta,
          });
        }
      });

      parsedLogs.sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      );

      const total = parsedLogs.length;
      const startIndex = (pageNumber - 1) * pageSize;
      const endIndex = startIndex + pageSize;
      const paginatedLogs = parsedLogs.slice(startIndex, endIndex);

      return res.json(
        successResponse({
          logs: paginatedLogs,
          pagination: {
            page: pageNumber,
            limit: pageSize,
            total,
            totalPages: Math.max(1, Math.ceil(total / pageSize)),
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
   * Clear cache
   * POST /api/admin/cache/clear
   */
  async clearCache(req, res) {
    try {
      await priceCache.clearCache();

      logger.info("Cache cleared by admin", { adminId: req.user.id });

      return res.json(successResponse(null, "کش با موفقیت پاک شد"));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get order queue status
   * GET /api/admin/queue/status
   */
  async getQueueStatus(req, res) {
    try {
      const status = await orderQueue.getQueueStatus();

      return res.json(successResponse(status));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get order queue items
   * GET /api/admin/queue/items
   */
  async getQueueItems(req, res) {
    try {
      const { page = 1, limit = 50 } = req.query;
      const result = await orderQueue.getQueueItems({ page, limit });

      return res.json(successResponse(result));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get orders currently being processed
   * GET /api/admin/queue/processing
   */
  async getQueueProcessing(req, res) {
    try {
      const { page = 1, limit = 50 } = req.query;
      const result = await orderQueue.getProcessingItems({ page, limit });

      return res.json(successResponse(result));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Clear order queue (super admin only)
   * POST /api/admin/queue/clear
   */
  async clearQueue(req, res) {
    try {
      await orderQueue.clearQueue();

      logger.warn("Order queue cleared by super admin", {
        adminId: req.user.id,
      });

      return res.json(successResponse(null, "صف سفارشات پاک شد"));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get rate-limit bans (super admin only)
   * GET /api/admin/rate-limit/bans
   */
  async getRateLimitBans(req, res) {
    try {
      if (!SECURITY_CONFIG.RATE_LIMIT.BAN_FEATURE_ENABLED) {
        return res.json(
          successResponse({
            enabled: false,
            items: [],
          })
        );
      }

      const identifiers = await redisOps.smembers(REDIS_KEYS.RATE_BAN_LIST);
      const items = [];

      for (const id of identifiers) {
        const ban = await redisOps.get(REDIS_KEYS.RATE_BAN(id));
        if (ban) {
          items.push(ban);
        } else {
          await redisOps.srem(REDIS_KEYS.RATE_BAN_LIST, id);
        }
      }

      return res.json(
        successResponse({
          enabled: true,
          items,
        })
      );
    } catch (error) {
      logger.logError(error, req, { scope: "getRateLimitBans" });
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Unban an identifier (super admin only)
   * POST /api/admin/rate-limit/unban
   */
  async unbanIdentifier(req, res) {
    try {
      if (!SECURITY_CONFIG.RATE_LIMIT.BAN_FEATURE_ENABLED) {
        return res
          .status(RESPONSE_CODES.BAD_REQUEST)
          .json(errorResponse("قابلیت بن کردن فعال نیست"));
      }

      const { identifier } = req.body || {};
      if (!identifier) {
        return res
          .status(RESPONSE_CODES.BAD_REQUEST)
          .json(errorResponse("identifier الزامی است"));
      }

      await redisOps.del(REDIS_KEYS.RATE_BAN(identifier));
      await redisOps.srem(REDIS_KEYS.RATE_BAN_LIST, identifier);

      logger.warn("Identifier unbanned by super admin", {
        adminId: req.user.id,
        identifier,
      });

      return res.json(successResponse({ unbanned: identifier }));
    } catch (error) {
      logger.logError(error, req, { scope: "unbanIdentifier" });
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get all prices with sources (admin)
   * GET /api/admin/prices
   */
  async getAllPricesAdmin(req, res) {
    try {
      const bestPrices = await priceCache.getAllPrices();

      const productTypes = Object.values(PRODUCT_TYPES);
      const data = {};

      await Promise.all(
        productTypes.map(async (productType) => {
          const sources = await Price.getLatestByProduct(productType);
          data[productType] = {
            best_price: bestPrices?.[productType] || null,
            sources,
          };
        })
      );

      return res.json(successResponse(data));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get price history (admin, paginated)
   * GET /api/admin/prices/history
   */
  async getPriceHistoryAdmin(req, res) {
    try {
      const {
        productType,
        hours = 24,
        page = 1,
        limit = 20,
        includeChart = "true",
        chartLimit = 500,
      } = req.query;

      if (!productType || !Object.values(PRODUCT_TYPES).includes(productType)) {
        return res
          .status(RESPONSE_CODES.BAD_REQUEST)
          .json(errorResponse("نوع محصول نامعتبر است"));
      }

      const safePage = Math.max(parseInt(page) || 1, 1);
      const safeLimit = Math.min(Math.max(parseInt(limit) || 20, 1), 100);
      const safeHours = Math.max(parseInt(hours) || 24, 1);
      const safeChartLimit = Math.max(
        Math.min(parseInt(chartLimit) || 500, 1000),
        1
      );
      const shouldIncludeChart =
        includeChart === true ||
        includeChart === "true" ||
        includeChart === "1" ||
        includeChart === 1;

      const { count, rows } = await Price.getPriceHistoryPaginated(
        productType,
        {
          hours: safeHours,
          page: safePage,
          limit: safeLimit,
        }
      );

      const chart = shouldIncludeChart
        ? await Price.getPriceHistoryForChart(
            productType,
            safeHours,
            safeChartLimit
          )
        : undefined;

      const responseData = {
        items: rows,
        pagination: {
          page: safePage,
          limit: safeLimit,
          total: count,
          totalPages: Math.ceil(count / safeLimit),
        },
      };

      if (chart) {
        responseData.chart = chart;
      }

      return res.json(successResponse(responseData));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Force refresh prices
   * PUT /api/admin/prices/refresh
   */
  async refreshPrices(req, res) {
    try {
      // Clear price cache to force refresh
      await priceCache.clearCache();

      logger.info("Prices refreshed by admin", { adminId: req.user.id });

      return res.json(successResponse(null, "قیمت‌ها با موفقیت بازیابی شد"));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get trading availability flags (admin)
   * GET /api/admin/trading/flags
   */
  async getTradingFlags(req, res) {
    try {
      const flags = await tradingAvailabilityService.getFlagsDetailed();
      return res.json(successResponse(flags));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Update trading flag for a product (admin)
   * PUT /api/admin/trading/flags/:productType
   */
  async updateTradingFlag(req, res) {
    try {
      const { productType } = req.params;
      const { is_enabled, reason } = req.body;

      const flag = await tradingAvailabilityService.setFlag(productType, is_enabled, {
        reason,
        updatedBy: req.user.id,
      });

      logger.info("Trading flag updated by admin", {
        adminId: req.user.id,
        productType,
        is_enabled,
      });

      return res.json(
        successResponse(
          flag.toJSON(),
          is_enabled
            ? "ترید این محصول فعال شد"
            : "ترید این محصول غیرفعال شد"
        )
      );
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get VIP tier configuration
   * GET /api/admin/vip/tiers
   */
  async getVIPTiers(req, res) {
    try {
      const tiers = await VIPConfig.getActiveConfigs();

      return res.json(successResponse(tiers));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Update VIP tier configuration (super admin only)
   * PUT /api/admin/vip/tiers
   */
  async updateVIPTiers(req, res) {
    try {
      const { tiers } = req.body;

      // Update each tier
      for (const tierData of tiers) {
        const [tier] = await VIPConfig.findOrCreate({
          where: { tier: tierData.tier },
          defaults: tierData,
        });

        if (tier) {
          await tier.update(tierData);
        }
      }

      logger.info("VIP tiers updated by super admin", {
        adminId: req.user.id,
      });

      return res.json(successResponse(null, "تنظیمات VIP به‌روزرسانی شد"));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get user statement (admin)
   * GET /api/admin/statement/:userId
   */
  async getUserStatementAdmin(req, res) {
    try {
      const { userId } = req.params;
      const {
        range = "7d",
        from,
        to,
        page = 1,
        pageSize = 50,
      } = req.query;

      const statement = await statementService.getUserStatement({
        userId: parseInt(userId, 10),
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

  /**
   * Update global trading status (admin)
   * POST /api/admin/trading/status
   */
  async updateTradingStatus(req, res) {
    try {
      const { isOpen, nextOpenAt } = req.body;

      const status = await tradingStatusService.setStatus({
        isOpen,
        nextOpenAt,
      });

      logger.info("Trading status updated by admin", {
        adminId: req.user.id,
        isOpen,
        nextOpenAt: status.nextOpenAt,
      });

      return res.json(
        successResponse(
          status,
          isOpen ? "معاملات باز شد" : "معاملات به صورت سراسری بسته شد"
        )
      );
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }
}

module.exports = new AdminController();
