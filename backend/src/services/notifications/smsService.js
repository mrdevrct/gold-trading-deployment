const fetch = typeof global.fetch === "function" ? global.fetch : null;
const { SMS_CONFIG } = require("../../config/sms");
const logger = require("../../utils/logger");

class SMSService {
  constructor() {
    this.configWarningLogged = false;
  }

  isConfigured() {
    const hasPattern =
      SMS_CONFIG.LOGIN_PATTERN_CODE || SMS_CONFIG.OTP_PATTERN_CODE;

    return (
      SMS_CONFIG.ENABLED &&
      SMS_CONFIG.API_KEY &&
      SMS_CONFIG.DEFAULT_LINE_NUMBER &&
      hasPattern
    );
  }

  ensureConfigured() {
    if (this.isConfigured()) {
      return true;
    }

    if (!this.configWarningLogged) {
      logger.warn(
        "SMS service is not fully configured. Pattern messages are disabled."
      );
      this.configWarningLogged = true;
    }
    return false;
  }

  normalizeRecipient(phone) {
    if (!phone) {
      return "";
    }

    const rawDigits = phone.replace(/\D/g, "");
    const digits = rawDigits.startsWith("00") ? rawDigits.slice(2) : rawDigits;
    const wantsE164 = SMS_CONFIG.RECIPIENT_FORMAT === "e164";

    if (wantsE164) {
      if (digits.startsWith("98")) {
        return `+${digits}`;
      }

      if (digits.startsWith("9") && digits.length === 10) {
        return `+98${digits}`;
      }

      if (digits.startsWith("0") && digits.length === 11) {
        return `+98${digits.slice(1)}`;
      }

      return digits ? `+${digits}` : "";
    }

    if (digits.startsWith("09")) {
      return digits;
    }

    if (digits.startsWith("9") && digits.length === 10) {
      return `0${digits}`;
    }

    if (digits.startsWith("98")) {
      return `0${digits.slice(2)}`;
    }

    return digits;
  }

  isIPPanel() {
    return SMS_CONFIG.PROVIDER === "ippanel";
  }

  buildHeaders() {
    const headers = {
      Accept: "application/json",
      "Content-Type": "application/json",
    };

    if (this.isIPPanel()) {
      headers.Authorization = SMS_CONFIG.API_KEY;
    } else {
      headers["Api-Key"] = SMS_CONFIG.API_KEY;
    }

    return headers;
  }

  buildPayload({ code, recipient, attributes, lineNumber, numberFormat }) {
    if (this.isIPPanel()) {
      const payload = {
        sending_type: "pattern",
        from_number: lineNumber,
        code,
        recipients: [recipient],
      };

      if (attributes && Object.keys(attributes).length > 0) {
        payload.params = attributes;
      }

      return payload;
    }

    const payload = {
      code,
      recipient,
      line_number: lineNumber,
      number_format: numberFormat,
    };

    if (attributes && Object.keys(attributes).length > 0) {
      payload.attributes = attributes;
    }

    return payload;
  }

  formatLoginTime(dateInput) {
    const date = dateInput ? new Date(dateInput) : new Date();
    if (Number.isNaN(date.getTime())) {
      return "";
    }

    try {
      return date.toLocaleString("fa-IR", {
        timeZone: SMS_CONFIG.TIMEZONE,
        hour12: false,
      });
    } catch {
      return date.toISOString();
    }
  }

  resolveAttributeSource(source, user, context = {}) {
    const valueMap = {
      username: user.username,
      full_name: user.full_name || user.username,
      phone: this.normalizeRecipient(user.phone || ""),
      ip: context.ip,
      login_time:
        context.loginTimeFormatted ||
        this.formatLoginTime(context.loginTime || user.last_login_at),
      user_agent: context.userAgent,
    };

    if (Object.prototype.hasOwnProperty.call(valueMap, source)) {
      return valueMap[source] ?? "";
    }

    // If the provided source does not match any predefined key,
    // treat it as a literal value that should be sent to the API.
    return source;
  }

  buildAttributes(user, context = {}) {
    const attributeMap = SMS_CONFIG.LOGIN_ATTRIBUTE_MAP || {};
    const attributes = {};

    for (const [patternKey, source] of Object.entries(attributeMap)) {
      const value = this.resolveAttributeSource(source, user, context);
      if (value !== undefined && value !== null && value !== "") {
        attributes[patternKey] = value;
      }
    }

    return attributes;
  }

  async sendPatternMessage({
    code,
    recipient,
    attributes = {},
    lineNumber = SMS_CONFIG.DEFAULT_LINE_NUMBER,
    numberFormat = SMS_CONFIG.NUMBER_FORMAT,
  }) {
    if (!this.ensureConfigured()) {
      return { success: false, reason: "SMS_DISABLED" };
    }

    if (!fetch) {
      logger.error(
        "Fetch API is unavailable. Please use Node.js 18+ or provide a fetch polyfill."
      );
      return { success: false, reason: "FETCH_UNAVAILABLE" };
    }

    const normalizedRecipient = this.normalizeRecipient(recipient);

    if (!code || !normalizedRecipient || !lineNumber) {
      logger.warn("Missing required SMS parameters", {
        hasCode: Boolean(code),
        hasRecipient: Boolean(normalizedRecipient),
        hasLineNumber: Boolean(lineNumber),
      });
      return { success: false, reason: "MISSING_PARAMETERS" };
    }

    const payload = this.buildPayload({
      code,
      recipient: normalizedRecipient,
      attributes,
      lineNumber,
      numberFormat,
    });

    logger.info("SMS send attempt", {
      provider: SMS_CONFIG.PROVIDER,
      url: SMS_CONFIG.BASE_URL,
      payload,
    });

    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      SMS_CONFIG.REQUEST_TIMEOUT
    );

    try {
      const response = await fetch(SMS_CONFIG.BASE_URL, {
        method: "POST",
        headers: this.buildHeaders(),
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      clearTimeout(timeout);

      const raw = await response.text();
      let data;
      try {
        data = raw ? JSON.parse(raw) : null;
      } catch {
        data = raw;
      }

      if (!response.ok) {
        logger.error("SMS provider responded with an error", {
          status: response.status,
          body: data,
          payload,
        });
        return {
          success: false,
          status: response.status,
          data,
        };
      }

      logger.info("Pattern-based SMS sent successfully", {
        recipient: normalizedRecipient,
        code,
        response: data,
      });

      return {
        success: true,
        status: response.status,
        data,
      };
    } catch (error) {
      clearTimeout(timeout);
      logger.logError(error, null, {
        context: "sms_service",
        endpoint: SMS_CONFIG.BASE_URL,
        payload,
      });

      return {
        success: false,
        error: error.message,
      };
    }
  }

  async sendLoginNotification(user, context = {}) {
    if (!this.ensureConfigured()) {
      return { success: false, reason: "SMS_DISABLED" };
    }

    if (!user?.phone) {
      logger.warn("Cannot send login SMS because user has no phone number", {
        userId: user?.id,
        username: user?.username,
      });
      return { success: false, reason: "MISSING_PHONE" };
    }

    const recipient = this.normalizeRecipient(user.phone);
    const attributes = this.buildAttributes(user, {
      ...context,
      loginTimeFormatted: this.formatLoginTime(context.loginTime),
    });

    return await this.sendPatternMessage({
      code: SMS_CONFIG.LOGIN_PATTERN_CODE,
      recipient,
      attributes,
      lineNumber: SMS_CONFIG.DEFAULT_LINE_NUMBER,
      numberFormat: SMS_CONFIG.NUMBER_FORMAT,
    });
  }
}

module.exports = new SMSService();
