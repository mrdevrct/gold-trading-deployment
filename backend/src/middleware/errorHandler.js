const logger = require("../utils/logger");
const { errorResponse } = require("../utils/helpers");
const { RESPONSE_CODES, ERROR_MESSAGES } = require("../config/constants");

/**
 * Global error handler middleware
 */
const errorHandler = (err, req, res, next) => {
  // Log the error
  logger.logError(err, req, {
    middleware: "errorHandler",
    body: req.body,
    query: req.query,
    params: req.params,
  });

  // Default error response
  let statusCode = RESPONSE_CODES.SERVER_ERROR;
  let message = ERROR_MESSAGES.SERVER_ERROR;
  let errors = null;

  // Handle specific error types
  if (err.name === "ValidationError") {
    statusCode = RESPONSE_CODES.BAD_REQUEST;
    message = ERROR_MESSAGES.VALIDATION_ERROR;
    errors = Object.values(err.errors).map((e) => ({
      field: e.path,
      message: e.message,
    }));
  } else if (err.name === "UnauthorizedError") {
    statusCode = RESPONSE_CODES.UNAUTHORIZED;
    message = ERROR_MESSAGES.UNAUTHORIZED;
  } else if (err.name === "ForbiddenError") {
    statusCode = RESPONSE_CODES.FORBIDDEN;
    message = "دسترسی به این منبع ممنوع است";
  } else if (err.name === "NotFoundError") {
    statusCode = RESPONSE_CODES.NOT_FOUND;
    message = "منبع درخواستی یافت نشد";
  } else if (err.name === "ConflictError") {
    statusCode = RESPONSE_CODES.CONFLICT;
    message = err.message || "تداخل در داده‌ها";
  } else if (err.name === "SequelizeValidationError") {
    statusCode = RESPONSE_CODES.BAD_REQUEST;
    message = ERROR_MESSAGES.VALIDATION_ERROR;
    errors = err.errors.map((e) => ({
      field: e.path,
      message: e.message,
    }));
  } else if (err.name === "SequelizeUniqueConstraintError") {
    statusCode = RESPONSE_CODES.CONFLICT;
    message = "مقدار تکراری - این اطلاعات قبلاً ثبت شده است";
    errors = err.errors.map((e) => ({
      field: e.path,
      message: `${e.path} تکراری است`,
    }));
  } else if (err.name === "SequelizeForeignKeyConstraintError") {
    statusCode = RESPONSE_CODES.BAD_REQUEST;
    message = "ارجاع به رکورد نامعتبر";
  } else if (err.name === "JsonWebTokenError") {
    statusCode = RESPONSE_CODES.UNAUTHORIZED;
    message = ERROR_MESSAGES.TOKEN_INVALID;
  } else if (err.name === "TokenExpiredError") {
    statusCode = RESPONSE_CODES.UNAUTHORIZED;
    message = ERROR_MESSAGES.TOKEN_EXPIRED;
  } else if (err.statusCode) {
    // Custom error with statusCode
    statusCode = err.statusCode;
    message = err.message || message;
    errors = err.errors || null;
  }

  // Send error response
  res.status(statusCode).json(errorResponse(message, errors));
};

/**
 * 404 Not Found handler
 */
const notFoundHandler = (req, res) => {
  logger.warn("404 Not Found", {
    method: req.method,
    url: req.url,
    ip: req.ip,
  });

  // For non-API routes (likely direct browser hits/attacks), show friendly page
  if (!req.path.startsWith("/api")) {
    return res.redirect("/welcome");
  }

  res
    .status(RESPONSE_CODES.NOT_FOUND)
    .json(errorResponse("مسیر درخواستی یافت نشد"));
};

/**
 * Async handler wrapper - catches async errors
 */
const asyncHandler = (fn) => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

/**
 * Create custom error
 */
class AppError extends Error {
  constructor(
    message,
    statusCode = RESPONSE_CODES.SERVER_ERROR,
    errors = null
  ) {
    super(message);
    this.statusCode = statusCode;
    this.errors = errors;
    this.name = "AppError";
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * Create validation error
 */
class ValidationError extends AppError {
  constructor(message, errors = null) {
    super(message, RESPONSE_CODES.BAD_REQUEST, errors);
    this.name = "ValidationError";
  }
}

/**
 * Create unauthorized error
 */
class UnauthorizedError extends AppError {
  constructor(message = ERROR_MESSAGES.UNAUTHORIZED) {
    super(message, RESPONSE_CODES.UNAUTHORIZED);
    this.name = "UnauthorizedError";
  }
}

/**
 * Create forbidden error
 */
class ForbiddenError extends AppError {
  constructor(message = "دسترسی ممنوع") {
    super(message, RESPONSE_CODES.FORBIDDEN);
    this.name = "ForbiddenError";
  }
}

/**
 * Create not found error
 */
class NotFoundError extends AppError {
  constructor(message = "یافت نشد") {
    super(message, RESPONSE_CODES.NOT_FOUND);
    this.name = "NotFoundError";
  }
}

/**
 * Create conflict error
 */
class ConflictError extends AppError {
  constructor(message = "تداخل در داده‌ها") {
    super(message, RESPONSE_CODES.CONFLICT);
    this.name = "ConflictError";
  }
}

module.exports = {
  errorHandler,
  notFoundHandler,
  asyncHandler,
  AppError,
  ValidationError,
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
};
