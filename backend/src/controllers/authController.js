const { randomInt } = require("crypto");
const jwt = require("jsonwebtoken");
const { User } = require("../models");
const jwtService = require("../services/auth/jwtService");
const { successResponse, errorResponse } = require("../utils/helpers");
const {
  RESPONSE_CODES,
  ERROR_MESSAGES,
  TIMEOUTS,
  WS_EVENTS,
  USER_ROLES,
} = require("../config/constants");
const { SECURITY_CONFIG, csrfService } = require("../config/security");
const { redisOps, REDIS_KEYS } = require("../config/redis");
const { checkBan } = require("../middleware/rateLimiter");
const logger = require("../utils/logger");
const smsService = require("../services/notifications/smsService");
const otpServiceModule = require("../services/auth/otpService");
const otpService = otpServiceModule;
const { OTPError } = otpServiceModule;
const { SMS_CONFIG } = require("../config/sms");
const notificationSocket = require("../services/websocket/notificationSocket");

const COOKIE_SECURE_ENV = process.env.COOKIE_SECURE;
const ACCOUNT_BAN_ENABLED =
  SECURITY_CONFIG.USER_BAN.ENABLED &&
  process.env.ACCOUNT_BAN_ENABLED !== "false";
const ACCESS_TOKEN_COOKIE = "access_token";
const REFRESH_TOKEN_COOKIE = "refresh_token";
const USER_ROLE_COOKIE = "user_role";
const ACCESS_TOKEN_MAX_AGE = 12 * 60 * 60 * 1000; // 12h
const REFRESH_TOKEN_MAX_AGE = 7 * 24 * 60 * 60 * 1000; // 7d
const ALLOW_ACCESS_TOKEN_REFRESH =
  process.env.ALLOW_ACCESS_TOKEN_REFRESH === "true";

// Extract client IP with proxy/XFF support and local normalization
const getClientIp = (req) => {
  const normalize = (ip) => {
    if (!ip) return "";
    const first = ip.split(",")[0].trim();
    if (first === "::1") return "127.0.0.1";
    if (first.startsWith("::ffff:")) return first.substring(7);
    return first;
  };

  const xff = normalize(req.headers["x-forwarded-for"]);
  if (xff) return xff;

  const xReal = normalize(req.headers["x-real-ip"]);
  if (xReal) return xReal;

  const fallback = normalize(
    req.connection?.remoteAddress ||
      req.socket?.remoteAddress ||
      req.ip ||
      ""
  );

  return fallback;
};

const shouldUseSecureCookies = (req) => {
  if (COOKIE_SECURE_ENV === "true") return true;
  if (COOKIE_SECURE_ENV === "false") return false;

  const forwardedProto = String(req.headers["x-forwarded-proto"] || "")
    .split(",")[0]
    .trim()
    .toLowerCase();

  return forwardedProto === "https" || Boolean(req.secure);
};

const setAuthCookies = (res, tokens, req) => {
  if (!tokens?.accessToken || !tokens?.refreshToken) return;
  const secure = shouldUseSecureCookies(req);

  const baseOptions = {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/",
  };

  res.cookie(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
    ...baseOptions,
    maxAge: ACCESS_TOKEN_MAX_AGE,
  });

  res.cookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
    ...baseOptions,
    maxAge: REFRESH_TOKEN_MAX_AGE,
  });

  const decoded = jwt.decode(tokens.accessToken);
  const role = decoded?.role || tokens?.role || null;
  if (role) {
    res.cookie(USER_ROLE_COOKIE, role, {
      ...baseOptions,
      maxAge: ACCESS_TOKEN_MAX_AGE,
    });
  }
};

const clearAuthCookies = (res, req) => {
  const secure = shouldUseSecureCookies(req);
  const opts = {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/",
  };
  res.clearCookie(ACCESS_TOKEN_COOKIE, opts);
  res.clearCookie(REFRESH_TOKEN_COOKIE, opts);
  res.clearCookie(USER_ROLE_COOKIE, opts);
};

const handleOTPError = (error, res) => {
  const code = error?.code;
  if (!code) return false;

  const messageMap = {
    OTP_RESEND_LIMIT:
      "تعداد درخواست کد برای این شماره زیاد شده است. بعداً تلاش کنید.",
    OTP_RESEND_COOLDOWN:
      "لطفاً کمی صبر کنید و دوباره درخواست کد تأیید بدهید.",
    OTP_TOO_FREQUENT: "هر ۵ دقیقه فقط یک کد می‌توانید دریافت کنید.",
  };

  if (code === "OTP_RESEND_LIMIT" || code === "OTP_RESEND_COOLDOWN") {
    res
      .status(RESPONSE_CODES.RATE_LIMIT)
      .json(errorResponse(messageMap[code] || ERROR_MESSAGES.RATE_LIMIT_EXCEEDED));
    return true;
  }

  if (code === "OTP_TOO_FREQUENT") {
    res
      .status(RESPONSE_CODES.RATE_LIMIT)
      .json(errorResponse(messageMap[code] || ERROR_MESSAGES.RATE_LIMIT_EXCEEDED));
    return true;
  }

  return false;
};

class AuthController {
  /**
   * Register new user
   * POST /api/auth/register
   */
  async register(req, res) {
    try {
      const { username, password, full_name, phone } = req.body;
      const { Op } = require("sequelize");

      // Check if user already exists
      const existingUser = await User.findOne({
        where: {
          [Op.or]: [{ username }, { phone }],
        },
      });

      if (existingUser) {
        // If user is already verified, prevent duplicate registration
        if (existingUser.is_verified) {
          return res
            .status(RESPONSE_CODES.CONFLICT)
            .json(errorResponse("نام کاربری یا شماره موبایل قبلاً ثبت شده است"));
        }

        // User exists but not verified → resend OTP with cooldown rules
        if (!existingUser.is_active) {
          existingUser.is_active = true;
          await existingUser.save();
        }

        await otpService.sendOTP(existingUser.phone, "register", {
          userId: existingUser.id,
        });

        logger.info("Resent register OTP for pending user", {
          userId: existingUser.id,
          username: existingUser.username,
        });

        return res.status(RESPONSE_CODES.SUCCESS).json(
          successResponse(
            {
              user: existingUser.toJSON(),
              requires_verification: true,
            },
            "حساب شما ایجاد شده اما تأیید نشده است؛ کد تأیید مجدد ارسال شد"
          )
        );
      }

      const totalUsers = await User.count();
      const isFirstUser = totalUsers === 0;

      // Get default fee from system settings
      const SystemSetting = require("../models/SystemSetting");
      const defaultFee = await SystemSetting.get("system_fee");
      const { DEFAULT_FEES } = require("../config/constants");
      const userFee = defaultFee !== null && defaultFee !== undefined 
        ? Number(defaultFee) 
        : DEFAULT_FEES.SYSTEM_FEE;

      // Create user
      const user = await User.create({
        username,
        password,
        full_name,
        phone,
        role: isFirstUser ? USER_ROLES.SUPER_ADMIN : USER_ROLES.USER,
        is_verified: false,
        is_active: true,
        user_fee: userFee, // Set default fee from system settings
      });

      logger.info("User registered (pending verification)", {
        userId: user.id,
        username,
        role: user.role,
      });

      // Broadcast new user notification to connected admins/clients
      try {
        notificationSocket.broadcast({
          type: WS_EVENTS.USER_CREATED,
          event: WS_EVENTS.USER_CREATED,
          data: {
            userId: user.id,
            username: user.username,
            fullName: user.full_name,
            phone: user.phone,
            role: user.role,
          },
          timestamp: Date.now(),
        });
      } catch (broadcastError) {
        logger.error("Failed to broadcast user_created", {
          error: broadcastError.message,
          userId: user.id,
        });
      }

      // Send OTP for verification
      await otpService.sendOTP(user.phone, "register", { userId: user.id });

      return res.status(RESPONSE_CODES.CREATED).json(
        successResponse(
          {
            user: user.toJSON(),
            requires_verification: true,
          },
          "ثبت‌نام انجام شد. کد تأیید به شماره شما ارسال شد"
        )
      );
    } catch (error) {
      if (error instanceof OTPError && handleOTPError(error, res)) {
        return;
      }
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * User login
   * POST /api/auth/login
   */
  async login(req, res) {
    try {
      const { username, password } = req.body;
      const { Op } = require("sequelize");

      // Find user
      let user = await User.findOne({ where: { username } });

      // Allow login with phone as username fallback
      if (!user && /^09\d{9}$/.test(username)) {
        user = await User.findOne({ where: { phone: username } });
      }

      if (!user) {
        return res
          .status(RESPONSE_CODES.UNAUTHORIZED)
          .json(errorResponse(ERROR_MESSAGES.INVALID_CREDENTIALS));
      }

      const ban = await checkBan(`user:${user.id}`);
      if (ACCOUNT_BAN_ENABLED && ban && user.role !== "super_admin") {
        return res
          .status(RESPONSE_CODES.FORBIDDEN)
          .json(errorResponse("این حساب بن شده است"));
      }

      // Check if user is active
      if (!user.is_active) {
        return res
          .status(RESPONSE_CODES.FORBIDDEN)
          .json(errorResponse("حساب کاربری شما غیرفعال است"));
      }

      // Verify password
      const isPasswordValid = await user.comparePassword(password);

      if (!isPasswordValid) {
        return res
          .status(RESPONSE_CODES.UNAUTHORIZED)
          .json(errorResponse(ERROR_MESSAGES.INVALID_CREDENTIALS));
      }

      // Send OTP for login verification
      await otpService.sendOTP(user.phone, "login", { userId: user.id });

      logger.info("Login OTP sent", { userId: user.id, username });

      return res.json(
        successResponse(
          {
            requires_verification: true,
            phone: user.phone,
            is_verified: user.is_verified,
          },
          "کد تأیید برای ورود ارسال شد"
        )
      );
    } catch (error) {
      if (error instanceof OTPError && handleOTPError(error, res)) {
        return;
      }
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Phone-only login (OTP)
   * POST /api/auth/login-phone
   */
  async loginWithPhone(req, res) {
    try {
      const { phone } = req.body;

      const user = await User.findOne({ where: { phone } });

      if (!user) {
        return res
          .status(RESPONSE_CODES.UNAUTHORIZED)
          .json(errorResponse(ERROR_MESSAGES.INVALID_CREDENTIALS));
      }

      const ban = await checkBan(`user:${user.id}`);
      if (ACCOUNT_BAN_ENABLED && ban && user.role !== "super_admin") {
        return res
          .status(RESPONSE_CODES.FORBIDDEN)
          .json(errorResponse("این حساب بن شده است"));
      }

      if (!user.is_active) {
        return res
          .status(RESPONSE_CODES.FORBIDDEN)
          .json(errorResponse("حساب کاربری شما غیرفعال است"));
      }

      await otpService.sendOTP(user.phone, "login", { userId: user.id });

      logger.info("Phone login OTP sent", { userId: user.id, phone });

      return res.json(
        successResponse(
          {
            requires_verification: true,
            phone: user.phone,
            is_verified: user.is_verified,
          },
          "کد تأیید برای ورود ارسال شد"
        )
      );
    } catch (error) {
      if (error instanceof OTPError && handleOTPError(error, res)) {
        return;
      }
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * User logout
   * POST /api/auth/logout
   */
  async logout(req, res) {
    try {
      const refreshToken = req.body?.refreshToken;
      const tokenFromCookie = req.cookies?.[REFRESH_TOKEN_COOKIE];
      const effectiveToken = refreshToken || tokenFromCookie;

      if (!effectiveToken) {
        return res
          .status(RESPONSE_CODES.BAD_REQUEST)
          .json(errorResponse("توکن رفرش الزامی است"));
      }

      const verification = jwtService.verifyToken(effectiveToken);
      const userId = verification.valid ? verification.decoded?.id : null;

      const revoked = await jwtService.revokeRefreshToken(effectiveToken);

      if (!revoked) {
        return res
          .status(RESPONSE_CODES.BAD_REQUEST)
          .json(errorResponse("ابطال توکن ناموفق بود"));
      }

      clearAuthCookies(res, req);
      if (userId) {
        await redisOps.del(REDIS_KEYS.CSRF_TOKEN(userId));
      }
      res.clearCookie(SECURITY_CONFIG.CSRF.COOKIE_NAME, {
        httpOnly: false,
        secure: shouldUseSecureCookies(req),
        sameSite: "strict",
        path: "/",
      });
      logger.info("User logged out", { userId });

      return res.json(successResponse(null, "خروج موفقیت‌آمیز بود"));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Verify OTP for register/login
   * POST /api/auth/verify-otp
   */
  async verifyOTP(req, res) {
    try {
      const { phone, code, purpose = "login" } = req.body;

      const user = await User.findOne({ where: { phone } });

      if (!user) {
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse("کاربر یافت نشد"));
      }

      const ban = await checkBan(`user:${user.id}`);
      if (ACCOUNT_BAN_ENABLED && ban && user.role !== "super_admin") {
        return res
          .status(RESPONSE_CODES.FORBIDDEN)
          .json(errorResponse("این حساب بن شده است"));
      }

      const otpResult = await otpService.verifyOTP(phone, code, purpose);

      if (!otpResult.valid) {
        const message =
          otpResult.reason === "TOO_MANY_ATTEMPTS"
            ? "تعداد تلاش‌های ناموفق زیاد است. لطفاً کد جدید دریافت کنید."
            : "کد تأیید نامعتبر یا منقضی شده است";
        const status =
          otpResult.reason === "TOO_MANY_ATTEMPTS"
            ? RESPONSE_CODES.RATE_LIMIT
            : RESPONSE_CODES.BAD_REQUEST;

        return res.status(status).json(errorResponse(message));
      }

      user.is_verified = true;
      user.last_login_at = new Date();
      const clientIp = getClientIp(req);
      user.last_login_ip = clientIp;
      await user.save();

      // Broadcast user verification/activation to admin dashboards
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
            source: "verify_otp",
          },
          timestamp: Date.now(),
        });
      } catch (broadcastError) {
        logger.error("Failed to broadcast user_verified", {
          error: broadcastError.message,
          userId: user.id,
        });
      }

      const tokens = jwtService.generateTokenPair(user);
      const csrfToken = csrfService.generateToken();

      // Set secure cookies for tokens
      setAuthCookies(res, tokens, req);

      // Persist CSRF token for this user/session
      await redisOps.setex(
        REDIS_KEYS.CSRF_TOKEN(user.id),
        TIMEOUTS.CSRF_TOKEN_TTL,
        csrfToken
      );

      // Set CSRF cookie and header for frontend convenience
      res.cookie(SECURITY_CONFIG.CSRF.COOKIE_NAME, csrfToken, {
        httpOnly: false,
        secure: shouldUseSecureCookies(req),
        sameSite: "strict",
        maxAge: TIMEOUTS.CSRF_TOKEN_TTL * 1000,
      });
      res.setHeader(SECURITY_CONFIG.CSRF.HEADER_NAME, csrfToken);

      logger.info("OTP verified", {
        userId: user.id,
        purpose: otpResult.purpose,
      });

      // Optional: notify login via SMS
      smsService
        .sendLoginNotification(user, {
          ip: clientIp,
          userAgent: req.get("user-agent"),
          loginTime: user.last_login_at,
        })
        .catch((error) =>
          logger.logError(error, req, {
            context: "sms_login_notification",
          })
        );

      return res.json(
        successResponse(
          {
            user: user.toJSON(),
            ...tokens,
            csrfToken,
          },
          otpResult.purpose === "register"
            ? "حساب شما تأیید شد"
            : "ورود با موفقیت انجام شد"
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
   * Refresh access token
   * POST /api/auth/refresh
   */
  async refreshToken(req, res) {
    try {
      const { refreshToken } = req.body;
      const headerRefreshToken = req.headers["x-refresh-token"];
      const authHeader = req.headers["authorization"];
      const bearerToken = authHeader && authHeader.split(" ")[1];
      const tokenFromCookie = req.cookies?.[REFRESH_TOKEN_COOKIE];
      let effectiveToken =
        refreshToken || headerRefreshToken || tokenFromCookie;

      if (!effectiveToken) {
        if (bearerToken) {
          const verification = jwtService.verifyToken(bearerToken);
          if (
            verification.valid &&
            verification.decoded?.type === "refresh"
          ) {
            effectiveToken = bearerToken;
          }
        }
      }

      if (!effectiveToken) {
        if (!ALLOW_ACCESS_TOKEN_REFRESH) {
          return res
            .status(RESPONSE_CODES.BAD_REQUEST)
            .json(errorResponse("Refresh token الزامی است"));
        }

        const accessToken =
          bearerToken || req.cookies?.[ACCESS_TOKEN_COOKIE];

        if (!accessToken) {
          return res
            .status(RESPONSE_CODES.BAD_REQUEST)
            .json(errorResponse("Refresh token الزامی است"));
        }

        let decoded;
        try {
          decoded = jwt.verify(accessToken, SECURITY_CONFIG.JWT.SECRET, {
            ignoreExpiration: true,
          });
        } catch {
          return res
            .status(RESPONSE_CODES.UNAUTHORIZED)
            .json(errorResponse(ERROR_MESSAGES.TOKEN_INVALID));
        }

        if (!decoded?.id) {
          return res
            .status(RESPONSE_CODES.UNAUTHORIZED)
            .json(errorResponse(ERROR_MESSAGES.TOKEN_INVALID));
        }

        const user = await User.findByPk(decoded.id);
        if (!user) {
          return res
            .status(RESPONSE_CODES.UNAUTHORIZED)
            .json(errorResponse("کاربر یافت نشد"));
        }

        const accessTokenRefreshed = jwtService.generateAccessToken(user);

        res.cookie(ACCESS_TOKEN_COOKIE, accessTokenRefreshed, {
          httpOnly: true,
          secure: shouldUseSecureCookies(req),
          sameSite: "strict",
          path: "/",
          maxAge: ACCESS_TOKEN_MAX_AGE,
        });

        return res.json(
          successResponse(
            {
              accessToken: accessTokenRefreshed,
              expiresIn: SECURITY_CONFIG.JWT.ACCESS_TOKEN_EXPIRY,
            },
            "توکن با موفقیت تازه‌سازی شد"
          )
        );
      }

      const result = await jwtService.refreshAccessToken(effectiveToken);

      // Update access token cookie
      setAuthCookies(res, {
        accessToken: result.accessToken,
        refreshToken: effectiveToken,
      }, req);

      return res.json(successResponse(result, "توکن با موفقیت تازه‌سازی شد"));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.UNAUTHORIZED)
        .json(errorResponse(error.message || ERROR_MESSAGES.TOKEN_INVALID));
    }
  }

  /**
   * Get current user info
   * GET /api/auth/me
   */
  async getCurrentUser(req, res) {
    try {
      const user = await User.findByPk(req.user.id);

      if (!user) {
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse("کاربر یافت نشد"));
      }

      const ban = await checkBan(`user:${user.id}`);
      const payload = {
        ...user.toJSON(),
        is_banned: Boolean(ban),
        ban_reason: ban?.reason || null,
        ban_until: ban?.until || null,
      };

      res.cookie(USER_ROLE_COOKIE, user.role, {
        httpOnly: true,
        secure: shouldUseSecureCookies(req),
        sameSite: "strict",
        path: "/",
        maxAge: ACCESS_TOKEN_MAX_AGE,
      });

      return res.json(successResponse(payload));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Get CSRF token
   * GET /api/auth/csrf
   */
  async getCSRFToken(req, res) {
    try {
      const csrfToken = res.getHeader("x-csrf-token");

      return res.json(
        successResponse({
          csrfToken,
          expiresIn: 900, // 15 minutes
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
   * Change password
   * POST /api/auth/change-password
   */
  async changePassword(req, res) {
    try {
      const { currentPassword, newPassword } = req.body;

      if (!currentPassword || !newPassword) {
        return res
          .status(RESPONSE_CODES.BAD_REQUEST)
          .json(errorResponse("رمز فعلی و رمز جدید الزامی است"));
      }

      const user = await User.findByPk(req.user.id);

      if (!user) {
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse("کاربر یافت نشد"));
      }

      if (!user.password) {
        return res
          .status(RESPONSE_CODES.BAD_REQUEST)
          .json(errorResponse("رمز فعلی قابل تأیید نیست"));
      }

      // Verify current password
      const isPasswordValid = await user.comparePassword(currentPassword);

      if (!isPasswordValid) {
        return res
          .status(RESPONSE_CODES.UNAUTHORIZED)
          .json(errorResponse("رمز عبور فعلی اشتباه است"));
      }

      // Update password
      user.password = newPassword;
      await user.save();

      logger.info("Password changed", { userId: user.id });

      return res.json(successResponse(null, "رمز عبور با موفقیت تغییر کرد"));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Request password reset
   * POST /api/auth/forgot-password
   */
  async forgotPassword(req, res) {
    try {
      const { identifier, phone, username } = req.body;
      const lookup = identifier || phone || username;
      const { Op } = require("sequelize");

      if (!lookup) {
        return res
          .status(RESPONSE_CODES.BAD_REQUEST)
          .json(errorResponse("شماره موبایل یا نام کاربری الزامی است"));
      }

      const user = await User.findOne({
        where: {
          [Op.or]: [{ phone: lookup }, { username: lookup }],
        },
      });

      if (!user) {
        logger.info("Password reset requested for unknown user", { lookup });
        return res.json(
          successResponse(
            null,
            "اگر حسابی با این مشخصات وجود داشته باشد، لینک بازیابی ارسال می‌شود"
          )
        );
      }

      const reset = jwtService.generatePasswordResetToken(user);
      const resetCode = String(randomInt(100000, 999999));

      const stored = await redisOps.setex(
        REDIS_KEYS.PASSWORD_RESET(reset.jti),
        TIMEOUTS.PASSWORD_RESET_TTL,
        { userId: user.id, code: resetCode }
      );

      if (!stored) {
        throw new Error("Failed to persist password reset token");
      }

      // Send reset code via SMS (if configured)
      const patternCode =
        SMS_CONFIG.OTP_PATTERN_CODE || SMS_CONFIG.LOGIN_PATTERN_CODE;

      if (patternCode) {
        const codeParam = SMS_CONFIG.OTP_PARAM_KEY || "code";
        const smsResult = await smsService.sendPatternMessage({
          code: patternCode,
          recipient: user.phone,
          attributes: { [codeParam]: resetCode, purpose: "password_reset" },
          lineNumber: SMS_CONFIG.DEFAULT_LINE_NUMBER,
          numberFormat: SMS_CONFIG.NUMBER_FORMAT,
        });

        if (!smsResult.success) {
          logger.warn("Password reset SMS send failed", {
            userId: user.id,
            phone: user.phone,
            smsResult,
          });
        }
      } else {
        logger.warn("Password reset SMS not sent (pattern code missing)", {
          userId: user.id,
        });
      }

      logger.info("Password reset token generated", {
        userId: user.id,
        phone: user.phone,
      });

      return res.json(
        successResponse(
          {
            resetToken: reset.token,
            expiresIn: reset.ttlSeconds,
          },
          "کد بازیابی رمز عبور ارسال شد"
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
   * Reset password with token
   * POST /api/auth/reset-password
   */
  async resetPassword(req, res) {
    try {
      const { token, newPassword, code } = req.body;

      if (!token || !newPassword || !code) {
        return res
          .status(RESPONSE_CODES.BAD_REQUEST)
          .json(errorResponse("توکن، کد و رمز عبور جدید الزامی است"));
      }

      const verification = jwtService.verifyPasswordResetToken(token);

      if (!verification.valid) {
        return res
          .status(RESPONSE_CODES.BAD_REQUEST)
          .json(errorResponse(verification.message));
      }

      const { decoded } = verification;
      const resetKey = REDIS_KEYS.PASSWORD_RESET(decoded.jti);
      const stored = await redisOps.get(resetKey);

      if (
        !stored ||
        Number(stored.userId) !== Number(decoded.id) ||
        String(stored.code) !== String(code)
      ) {
        return res
          .status(RESPONSE_CODES.BAD_REQUEST)
          .json(errorResponse("کد یا توکن بازیابی نامعتبر یا منقضی شده است"));
      }

      const { MIN_LENGTH, MAX_LENGTH } = SECURITY_CONFIG.PASSWORD;
      const hasRequiredPattern = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/.test(
        newPassword
      );

      if (
        newPassword.length < MIN_LENGTH ||
        newPassword.length > MAX_LENGTH ||
        !hasRequiredPattern
      ) {
        return res
          .status(RESPONSE_CODES.BAD_REQUEST)
          .json(
            errorResponse(
              `رمز عبور باید بین ${MIN_LENGTH} تا ${MAX_LENGTH} کاراکتر و شامل حروف کوچک، بزرگ و عدد باشد`
            )
          );
      }

      const user = await User.findByPk(decoded.id);

      if (!user) {
        await redisOps.del(resetKey);
        return res
          .status(RESPONSE_CODES.NOT_FOUND)
          .json(errorResponse("کاربر یافت نشد"));
      }

      user.password = newPassword;
      await user.save();

      await redisOps.del(resetKey);

      logger.info("Password reset successful", { userId: user.id });

      return res.json(successResponse(null, "رمز عبور با موفقیت بازیابی شد"));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }

  /**
   * Verify email
   * GET /api/auth/verify-email/:token
   */
  async verifyEmail(req, res) {
    try {
      const { token } = req.params;

      // TODO: Verify email token

      return res.json(successResponse(null, "ایمیل با موفقیت تایید شد"));
    } catch (error) {
      logger.logError(error, req);
      return res
        .status(RESPONSE_CODES.SERVER_ERROR)
        .json(errorResponse(ERROR_MESSAGES.SERVER_ERROR));
    }
  }
}

module.exports = new AuthController();
