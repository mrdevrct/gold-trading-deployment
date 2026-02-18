const swaggerJsdoc = require("swagger-jsdoc");

const shouldEnableDocs =
  process.env.ENABLE_API_DOCS === "true" ||
  (process.env.NODE_ENV || "development") !== "production";

const servers = [
  {
    url: process.env.SWAGGER_BASE_URL || "http://localhost:8080/api",
    description: "API server",
  },
];

const securitySchemes = {
  bearerAuth: {
    type: "http",
    scheme: "bearer",
    bearerFormat: "JWT",
    description:
      "Paste the JWT access token (without Bearer prefix) to authorize protected endpoints.",
  },
};

const sharedResponses = {
  BadRequest: {
    description: "Bad request",
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ErrorResponse" },
      },
    },
  },
  Unauthorized: {
    description: "Unauthorized",
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ErrorResponse" },
      },
    },
  },
  Forbidden: {
    description: "Forbidden",
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ErrorResponse" },
      },
    },
  },
  NotFound: {
    description: "Not Found",
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ErrorResponse" },
      },
    },
  },
  ServerError: {
    description: "Server error",
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ErrorResponse" },
      },
    },
  },
};

const swaggerDefinition = {
  openapi: "3.0.1",
  info: {
    title: "Gold Trading API",
    version: process.env.API_VERSION || "1.0.0",
    description:
      "REST API documentation for the Gold Trading platform (auth, prices, orders, users, admin).",
  },
  servers,
  tags: [
    { name: "Health", description: "Health and diagnostics" },
    { name: "Auth", description: "Authentication and account security" },
    { name: "Prices", description: "Price retrieval and calculations" },
    { name: "Trading", description: "Trading availability and status" },
    { name: "Orders", description: "Order creation and management" },
    { name: "User", description: "User profile, notifications, statements" },
    { name: "Admin", description: "Administrative endpoints" },
  ],
  components: {
    securitySchemes,
    schemas: {
      ErrorResponse: {
        type: "object",
        properties: {
          success: { type: "boolean", example: false },
          message: { type: "string" },
          errors: { type: "array", items: { type: "object" } },
        },
      },
      SuccessResponse: {
        type: "object",
        properties: {
          success: { type: "boolean", example: true },
          message: { type: "string" },
          data: { type: "object" },
        },
      },
      AuthTokens: {
        type: "object",
        properties: {
          accessToken: { type: "string" },
          refreshToken: { type: "string" },
          csrfToken: { type: "string" },
          expiresIn: { type: "integer", description: "Seconds until expiry" },
        },
      },
      User: {
        type: "object",
        properties: {
          id: { type: "integer" },
          username: { type: "string" },
          phone: { type: "string" },
          full_name: { type: "string" },
          role: { type: "string", enum: ["user", "vip", "admin", "super_admin"] },
          is_active: { type: "boolean" },
          is_verified: { type: "boolean" },
          last_login_at: { type: "string", format: "date-time" },
          last_login_ip: { type: "string" },
        },
      },
      Price: {
        type: "object",
        properties: {
          product_type: { type: "string" },
          buy: { type: "number" },
          sell: { type: "number" },
          source: { type: "string" },
          timestamp: { type: "string", format: "date-time" },
        },
      },
      Order: {
        type: "object",
        properties: {
          id: { type: "string" },
          user_id: { type: "integer" },
          product_type: { type: "string" },
          amount: { type: "number" },
          status: {
            type: "string",
            enum: [
              "pending",
              "processing",
              "completed",
              "failed",
              "cancelled",
              "expired",
            ],
          },
          created_at: { type: "string", format: "date-time" },
          updated_at: { type: "string", format: "date-time" },
        },
      },
      Pagination: {
        type: "object",
        properties: {
          page: { type: "integer" },
          limit: { type: "integer" },
          total: { type: "integer" },
        },
      },
      CreateOrderRequest: {
        type: "object",
        required: ["product_type", "amount", "price_snapshot", "payment_reference"],
        properties: {
          product_type: { type: "string" },
          amount: {
            type: "number",
            minimum: 0.000001,
            maximum: 1000,
            description:
              "برای محصولات طلا اعشاری بزرگ‌تر از صفر مجاز است؛ برای سکه باید عدد صحیح بین 1 تا 1000 باشد.",
          },
          price_snapshot: { type: "number" },
          payment_reference: { type: "string" },
          website: { type: "string" },
        },
      },
      RegisterRequest: {
        type: "object",
        required: ["username", "password", "full_name", "phone"],
        properties: {
          username: { type: "string" },
          password: { type: "string", format: "password" },
          full_name: { type: "string" },
          phone: { type: "string", example: "09123456789" },
        },
      },
      LoginRequest: {
        type: "object",
        required: ["username", "password"],
        properties: {
          username: { type: "string" },
          password: { type: "string", format: "password" },
        },
      },
      PhoneLoginRequest: {
        type: "object",
        required: ["phone"],
        properties: {
          phone: { type: "string", example: "09123456789" },
        },
      },
      VerifyOtpRequest: {
        type: "object",
        required: ["phone", "code", "purpose"],
        properties: {
          phone: { type: "string", example: "09123456789" },
          code: { type: "string", example: "123456" },
          purpose: { type: "string", enum: ["login", "register"] },
        },
      },
      ChangePasswordRequest: {
        type: "object",
        required: ["currentPassword", "newPassword"],
        properties: {
          currentPassword: { type: "string", format: "password" },
          newPassword: { type: "string", format: "password" },
        },
      },
      ResetPasswordRequest: {
        type: "object",
        required: ["token", "code", "newPassword"],
        properties: {
          token: { type: "string" },
          code: { type: "string" },
          newPassword: { type: "string", format: "password" },
        },
      },
      UpdateUserFeeRequest: {
        type: "object",
        required: ["fee"],
        properties: { fee: { type: "number" } },
      },
      UpdatePurchaseLimitsRequest: {
        type: "object",
        properties: {
          daily_limit: { type: "number" },
          transaction_limit: { type: "number" },
        },
      },
      UpdateUserRoleRequest: {
        type: "object",
        required: ["role"],
        properties: {
          role: {
            type: "string",
            enum: ["user", "vip", "admin", "super_admin"],
          },
        },
      },
      UpdateTradingStatusRequest: {
        type: "object",
        required: ["isOpen"],
        properties: {
          isOpen: { type: "boolean" },
          nextOpenAt: { type: "string", format: "date-time" },
        },
      },
    },
  },
  paths: {
    "/health": {
      get: {
        tags: ["Health"],
        summary: "Basic health check",
        responses: {
          200: { description: "OK" },
          500: sharedResponses.ServerError,
        },
      },
    },
    "/health/full": {
      get: {
        tags: ["Health"],
        summary: "Full health check (DB/Redis/WebSocket)",
        responses: {
          200: { description: "OK" },
          500: sharedResponses.ServerError,
        },
      },
    },
    "/version": {
      get: {
        tags: ["Health"],
        summary: "API version and environment",
        responses: { 200: { description: "Version" } },
      },
    },
    "/auth/register": {
      post: {
        tags: ["Auth"],
        summary: "Register new user (sends OTP)",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/RegisterRequest" },
            },
          },
        },
        responses: {
          201: { description: "Registered, OTP sent" },
          400: sharedResponses.BadRequest,
          409: { description: "User exists" },
          500: sharedResponses.ServerError,
        },
      },
    },
    "/auth/login": {
      post: {
        tags: ["Auth"],
        summary: "Login with username/password (OTP challenge)",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/LoginRequest" },
            },
          },
        },
        responses: {
          200: { description: "OTP sent" },
          401: sharedResponses.Unauthorized,
          429: { description: "Rate limited" },
          500: sharedResponses.ServerError,
        },
      },
    },
    "/auth/login-phone": {
      post: {
        tags: ["Auth"],
        summary: "Login with phone (OTP challenge)",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/PhoneLoginRequest" },
            },
          },
        },
        responses: {
          200: { description: "OTP sent" },
          401: sharedResponses.Unauthorized,
          429: { description: "Rate limited" },
          500: sharedResponses.ServerError,
        },
      },
    },
    "/auth/verify-otp": {
      post: {
        tags: ["Auth"],
        summary: "Verify OTP for login/register and issue tokens",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/VerifyOtpRequest" },
            },
          },
        },
        responses: {
          200: {
            description: "OTP verified",
            content: {
              "application/json": {
                schema: {
                  allOf: [
                    { $ref: "#/components/schemas/SuccessResponse" },
                    {
                      type: "object",
                      properties: {
                        data: {
                          type: "object",
                          properties: {
                            user: { $ref: "#/components/schemas/User" },
                            accessToken: { type: "string" },
                            refreshToken: { type: "string" },
                            csrfToken: { type: "string" },
                            expiresIn: { type: "integer" },
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
          400: sharedResponses.BadRequest,
          429: { description: "Too many attempts" },
          500: sharedResponses.ServerError,
        },
      },
    },
    "/auth/logout": {
      post: {
        tags: ["Auth"],
        summary: "Logout and revoke refresh token",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: { refreshToken: { type: "string" } },
                required: ["refreshToken"],
              },
            },
          },
        },
        responses: {
          200: { description: "Logged out" },
          401: sharedResponses.Unauthorized,
          500: sharedResponses.ServerError,
        },
      },
    },
    "/auth/refresh": {
      post: {
        tags: ["Auth"],
        summary: "Refresh access token",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: { refreshToken: { type: "string" } },
                required: ["refreshToken"],
              },
            },
          },
        },
        responses: {
          200: { description: "Token refreshed" },
          401: sharedResponses.Unauthorized,
          500: sharedResponses.ServerError,
        },
      },
    },
    "/auth/me": {
      get: {
        tags: ["Auth"],
        summary: "Get current user",
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: "User",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/User" },
              },
            },
          },
          401: sharedResponses.Unauthorized,
        },
      },
    },
    "/auth/csrf": {
      get: {
        tags: ["Auth"],
        summary: "Get CSRF token",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "CSRF token" } },
      },
    },
    "/auth/change-password": {
      post: {
        tags: ["Auth"],
        summary: "Change password",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/ChangePasswordRequest" },
            },
          },
        },
        responses: {
          200: { description: "Password changed" },
          400: sharedResponses.BadRequest,
          401: sharedResponses.Unauthorized,
        },
      },
    },
    "/auth/forgot-password": {
      post: {
        tags: ["Auth"],
        summary: "Request password reset",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: { identifier: { type: "string" } },
                required: ["identifier"],
              },
            },
          },
        },
        responses: { 200: { description: "Reset code sent" } },
      },
    },
    "/auth/reset-password": {
      post: {
        tags: ["Auth"],
        summary: "Reset password with token and code",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/ResetPasswordRequest" },
            },
          },
        },
        responses: { 200: { description: "Password reset" } },
      },
    },
    "/auth/verify-email/{token}": {
      get: {
        tags: ["Auth"],
        summary: "Verify email by token",
        parameters: [
          {
            in: "path",
            name: "token",
            schema: { type: "string" },
            required: true,
          },
        ],
        responses: { 200: { description: "Email verified" } },
      },
    },
    "/prices": {
      get: {
        tags: ["Prices"],
        summary: "Get current prices",
        responses: {
          200: {
            description: "List of prices",
            content: {
              "application/json": {
                schema: {
                  type: "array",
                  items: { $ref: "#/components/schemas/Price" },
                },
              },
            },
          },
        },
      },
    },
    "/prices/{productType}": {
      get: {
        tags: ["Prices"],
        summary: "Get price for a product type",
        parameters: [
          {
            in: "path",
            name: "productType",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: {
          200: { description: "Price" },
          404: sharedResponses.NotFound,
        },
      },
    },
    "/prices/{productType}/calculate": {
      get: {
        tags: ["Prices"],
        summary: "Calculate final price with fees",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            in: "path",
            name: "productType",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: { 200: { description: "Calculated price" } },
      },
    },
    "/prices/{productType}/history": {
      get: {
        tags: ["Prices"],
        summary: "Get price history (admin)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { in: "path", name: "productType", schema: { type: "string" }, required: true },
        ],
        responses: { 200: { description: "History" }, 403: sharedResponses.Forbidden },
      },
    },
    "/prices/{productType}/sources": {
      get: {
        tags: ["Prices"],
        summary: "Get price by sources (auth)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { in: "path", name: "productType", required: true, schema: { type: "string" } },
        ],
        responses: { 200: { description: "Sources" } },
      },
    },
    "/prices/{productType}/comparison": {
      get: {
        tags: ["Prices"],
        summary: "Compare prices across sources",
        parameters: [
          { in: "path", name: "productType", required: true, schema: { type: "string" } },
        ],
        responses: { 200: { description: "Comparison" } },
      },
    },
    "/trading/status": {
      get: {
        tags: ["Trading"],
        summary: "Get trading status",
        responses: { 200: { description: "Trading status" } },
      },
    },
    "/orders": {
      post: {
        tags: ["Orders"],
        summary: "Create new order",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/CreateOrderRequest" },
            },
          },
        },
        responses: {
          201: { description: "Order created" },
          401: sharedResponses.Unauthorized,
          403: sharedResponses.Forbidden,
        },
      },
      get: {
        tags: ["Orders"],
        summary: "List user orders",
        security: [{ bearerAuth: [] }],
        parameters: [
          { in: "query", name: "page", schema: { type: "integer" } },
          { in: "query", name: "limit", schema: { type: "integer" } },
        ],
        responses: { 200: { description: "Orders list" } },
      },
    },
    "/orders/{orderId}": {
      get: {
        tags: ["Orders"],
        summary: "Get order by id",
        security: [{ bearerAuth: [] }],
        parameters: [
          { in: "path", name: "orderId", required: true, schema: { type: "string" } },
        ],
        responses: { 200: { description: "Order detail" } },
      },
    },
    "/orders/{orderId}/cancel": {
      put: {
        tags: ["Orders"],
        summary: "Cancel order",
        security: [{ bearerAuth: [] }],
        parameters: [
          { in: "path", name: "orderId", required: true, schema: { type: "string" } },
        ],
        responses: { 200: { description: "Order cancelled" } },
      },
    },
    "/orders/{orderId}/status": {
      get: {
        tags: ["Orders"],
        summary: "Get order status",
        security: [{ bearerAuth: [] }],
        parameters: [
          { in: "path", name: "orderId", required: true, schema: { type: "string" } },
        ],
        responses: { 200: { description: "Status" } },
      },
    },
    "/orders/stats/summary": {
      get: {
        tags: ["Orders"],
        summary: "Get user order stats",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Stats" } },
      },
    },
    "/user/profile": {
      get: {
        tags: ["User"],
        summary: "Get profile",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Profile" } },
      },
      put: {
        tags: ["User"],
        summary: "Update profile",
        security: [{ bearerAuth: [] }],
        requestBody: {
          content: {
            "application/json": { schema: { type: "object" } },
          },
        },
        responses: { 200: { description: "Updated" } },
      },
    },
    "/user/vip-status": {
      get: {
        tags: ["User"],
        summary: "Get VIP status",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "VIP status" } },
      },
    },
    "/user/vip-progress": {
      get: {
        tags: ["User"],
        summary: "Get VIP progress",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "VIP progress" } },
      },
    },
    "/user/statistics": {
      get: {
        tags: ["User"],
        summary: "Get user statistics",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Statistics" } },
      },
    },
    "/user/limits": {
      get: {
        tags: ["User"],
        summary: "Get user purchase limits",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Limits" } },
      },
    },
    "/user/orders/recent": {
      get: {
        tags: ["User"],
        summary: "Get recent orders",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Recent orders" } },
      },
    },
    "/user/notifications": {
      get: {
        tags: ["User"],
        summary: "List notifications",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Notifications" } },
      },
    },
    "/user/notifications/{notificationId}/read": {
      put: {
        tags: ["User"],
        summary: "Mark notification as read",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            in: "path",
            name: "notificationId",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: { 200: { description: "Read" } },
      },
    },
    "/user/notifications/{notificationId}": {
      delete: {
        tags: ["User"],
        summary: "Delete notification",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            in: "path",
            name: "notificationId",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: { 200: { description: "Deleted" } },
      },
    },
    "/user/activity": {
      get: {
        tags: ["User"],
        summary: "Get activity log",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Activity log" } },
      },
    },
    "/user/statement": {
      get: {
        tags: ["User"],
        summary: "Get user statement",
        security: [{ bearerAuth: [] }],
        parameters: [
          { in: "query", name: "range", schema: { type: "string" } },
          { in: "query", name: "from", schema: { type: "string", format: "date" } },
          { in: "query", name: "to", schema: { type: "string", format: "date" } },
        ],
        responses: { 200: { description: "Statement" } },
      },
    },
    "/admin/orders": {
      get: {
        tags: ["Admin"],
        summary: "Get all orders",
        security: [{ bearerAuth: [] }],
        parameters: [
          { in: "query", name: "page", schema: { type: "integer" } },
          { in: "query", name: "limit", schema: { type: "integer" } },
        ],
        responses: { 200: { description: "Orders" }, 403: sharedResponses.Forbidden },
      },
    },
    "/admin/orders/{orderId}": {
      get: {
        tags: ["Admin"],
        summary: "Get order details",
        security: [{ bearerAuth: [] }],
        parameters: [{ in: "path", name: "orderId", required: true, schema: { type: "string" } }],
        responses: { 200: { description: "Order detail" } },
      },
    },
    "/admin/users": {
      get: {
        tags: ["Admin"],
        summary: "Get all users",
        security: [{ bearerAuth: [] }],
        parameters: [
          { in: "query", name: "page", schema: { type: "integer" } },
          { in: "query", name: "limit", schema: { type: "integer" } },
        ],
        responses: { 200: { description: "Users" } },
      },
    },
    "/admin/users/{userId}": {
      get: {
        tags: ["Admin"],
        summary: "Get user details",
        security: [{ bearerAuth: [] }],
        parameters: [{ in: "path", name: "userId", required: true, schema: { type: "integer" } }],
        responses: { 200: { description: "User details" } },
      },
    },
    "/admin/users/{userId}/fee": {
      put: {
        tags: ["Admin"],
        summary: "Update user fee",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/UpdateUserFeeRequest" },
            },
          },
        },
        parameters: [{ in: "path", name: "userId", required: true, schema: { type: "integer" } }],
        responses: { 200: { description: "Updated" } },
      },
    },
    "/admin/users/{userId}/limits": {
      put: {
        tags: ["Admin"],
        summary: "Update user purchase limits",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/UpdatePurchaseLimitsRequest" },
            },
          },
        },
        parameters: [{ in: "path", name: "userId", required: true, schema: { type: "integer" } }],
        responses: { 200: { description: "Updated" } },
      },
    },
    "/admin/users/{userId}/role": {
      put: {
        tags: ["Admin"],
        summary: "Update user role (super admin)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/UpdateUserRoleRequest" },
            },
          },
        },
        parameters: [{ in: "path", name: "userId", required: true, schema: { type: "integer" } }],
        responses: { 200: { description: "Updated role" } },
      },
    },
    "/admin/users/{userId}/status": {
      put: {
        tags: ["Admin"],
        summary: "Activate/Deactivate user",
        security: [{ bearerAuth: [] }],
        parameters: [{ in: "path", name: "userId", required: true, schema: { type: "integer" } }],
        requestBody: {
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: { is_active: { type: "boolean" } },
              },
            },
          },
        },
        responses: { 200: { description: "Updated status" } },
      },
    },
    "/admin/settings": {
      get: {
        tags: ["Admin"],
        summary: "Get system settings",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Settings" } },
      },
      put: {
        tags: ["Admin"],
        summary: "Update system settings",
        security: [{ bearerAuth: [] }],
        requestBody: {
          content: { "application/json": { schema: { type: "object" } } },
        },
        responses: { 200: { description: "Updated settings" } },
      },
    },
    "/admin/extensions": {
      get: {
        tags: ["Admin"],
        summary: "List extensions",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Extensions" } },
      },
    },
    "/admin/extensions/{extId}": {
      get: {
        tags: ["Admin"],
        summary: "Extension details",
        security: [{ bearerAuth: [] }],
        parameters: [{ in: "path", name: "extId", required: true, schema: { type: "string" } }],
        responses: { 200: { description: "Extension" } },
      },
      delete: {
        tags: ["Admin"],
        summary: "Unregister extension",
        security: [{ bearerAuth: [] }],
        parameters: [{ in: "path", name: "extId", required: true, schema: { type: "string" } }],
        responses: { 200: { description: "Removed" } },
      },
    },
    "/admin/extensions/{extId}/health": {
      get: {
        tags: ["Admin"],
        summary: "Extension health",
        security: [{ bearerAuth: [] }],
        parameters: [{ in: "path", name: "extId", required: true, schema: { type: "string" } }],
        responses: { 200: { description: "Health" } },
      },
    },
    "/admin/stats/overview": {
      get: {
        tags: ["Admin"],
        summary: "System stats overview",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Stats" } },
      },
    },
    "/admin/stats/orders": {
      get: {
        tags: ["Admin"],
        summary: "Order stats",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Order stats" } },
      },
    },
    "/admin/stats/revenue": {
      get: {
        tags: ["Admin"],
        summary: "Revenue stats",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Revenue stats" } },
      },
    },
    "/admin/stats/users": {
      get: {
        tags: ["Admin"],
        summary: "User stats",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "User stats" } },
      },
    },
    "/admin/logs": {
      get: {
        tags: ["Admin"],
        summary: "System logs (super admin)",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Logs" } },
      },
    },
    "/admin/cache/clear": {
      post: {
        tags: ["Admin"],
        summary: "Clear cache",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Cache cleared" } },
      },
    },
    "/admin/queue/status": {
      get: {
        tags: ["Admin"],
        summary: "Order queue status",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Queue status" } },
      },
    },
    "/admin/queue/clear": {
      post: {
        tags: ["Admin"],
        summary: "Clear order queue (super admin)",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Queue cleared" } },
      },
    },
    "/admin/prices": {
      get: {
        tags: ["Admin"],
        summary: "Prices with sources",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Prices" } },
      },
    },
    "/admin/prices/refresh": {
      put: {
        tags: ["Admin"],
        summary: "Force refresh prices",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Refreshed" } },
      },
    },
    "/admin/trading/flags": {
      get: {
        tags: ["Admin"],
        summary: "Trading availability flags",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Flags" } },
      },
    },
    "/admin/trading/flags/{productType}": {
      put: {
        tags: ["Admin"],
        summary: "Update trading flag for product",
        security: [{ bearerAuth: [] }],
        parameters: [
          { in: "path", name: "productType", required: true, schema: { type: "string" } },
        ],
        requestBody: {
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: { isOpen: { type: "boolean" } },
              },
            },
          },
        },
        responses: { 200: { description: "Updated" } },
      },
    },
    "/admin/vip/tiers": {
      get: {
        tags: ["Admin"],
        summary: "Get VIP tiers config",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "VIP tiers" } },
      },
      put: {
        tags: ["Admin"],
        summary: "Update VIP tiers (super admin)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          content: {
            "application/json": { schema: { type: "object" } },
          },
        },
        responses: { 200: { description: "Updated tiers" } },
      },
    },
    "/admin/statement/{userId}": {
      get: {
        tags: ["Admin"],
        summary: "User statement (admin)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { in: "path", name: "userId", required: true, schema: { type: "integer" } },
          { in: "query", name: "range", schema: { type: "string" } },
          { in: "query", name: "from", schema: { type: "string", format: "date" } },
          { in: "query", name: "to", schema: { type: "string", format: "date" } },
        ],
        responses: { 200: { description: "Statement" } },
      },
    },
    "/admin/trading/status": {
      post: {
        tags: ["Admin"],
        summary: "Update global trading status",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/UpdateTradingStatusRequest" },
            },
          },
        },
        responses: { 200: { description: "Status updated" } },
      },
    },
  },
};

const swaggerSpec = swaggerJsdoc({
  definition: swaggerDefinition,
  apis: [], // Spec is defined programmatically above
});

module.exports = { swaggerSpec, shouldEnableDocs };
