# 📌 Node.js Backend System Documentation (Source Analysis)

## 0) Executive Summary
- Problem solved: real-time gold/coin trading with live price feeds, order execution via extensions, VIP discounts, and admin monitoring.
- Domain: fintech / commodities trading (gold and coin trading) with real-time pricing and order fulfillment.
- Main roles: `user`, `vip`, `admin`, `super_admin`, plus external `extension` clients for price/order execution.
- Core use cases: register/login with OTP, fetch live prices, calculate fees, place orders, track order status, receive notifications, manage VIP tiers, and administer trading availability.
- Architecture style: Express monolith with controllers/services, Redis for caching/queues/OTP/CSRF, Postgres via Sequelize, and WebSocket channels for realtime.

## 1) Tech Stack & Runtime
- Node.js: `>=18.0.0` (package.json engines; also required for global fetch in SMS service).
- Framework: Express (`src/app.js`).
- Database: PostgreSQL (Sequelize ORM + pg/pg-hstore).
- Cache/Queue: Redis (ioredis) for price cache, OTP, CSRF, rate limiting, queues, locks.
- Realtime: WebSocket (`ws`) channels for prices/orders/status/notifications.
- Security: Helmet, JWT, HMAC signatures, CSRF token flow, bcrypt password hashing.
- Docs: Swagger (programmatic spec in `src/config/swagger.js`, toggle via env).
- Local dev: `npm run dev` (nodemon, `.env` or `.env.local`).
- Prod: `npm start` (node `src/app.js`), Dockerfile builds a production image.
- Docker: `docker-compose.yml` spins up Postgres + Redis only; app runs separately.

## 2) Repository Structure (Full)

### Folder Tree (>= 3 levels)
```text
backend/
├── .DS_Store
├── .dockerignore
├── .env
├── .gitignore
├── Dockerfile
├── README.md
├── __tests__/
│   └── helpers.test.js
├── coverage/
├── data.txt
├── docker-compose.yml
├── logs/
├── node_modules/
├── nodemon.json
├── package-lock.json
├── package.json
├── scripts/
│   ├── clearBans.js
│   └── rapidPriceUpdateTest.js
└── src/
    ├── app.js
    ├── config/
    │   ├── constants.js
    │   ├── cors.js
    │   ├── database.js
    │   ├── redis.js
    │   ├── security.js
    │   ├── sms.js
    │   └── swagger.js
    ├── controllers/
    │   ├── adminController.js
    │   ├── authController.js
    │   ├── orderController.js
    │   ├── priceController.js
    │   ├── tradingController.js
    │   └── userController.js
    ├── middleware/
    │   ├── auth.js
    │   ├── csrf.js
    │   ├── errorHandler.js
    │   └── rateLimiter.js
    ├── models/
    │   ├── Extension.js
    │   ├── Notification.js
    │   ├── OTPCode.js
    │   ├── Order.js
    │   ├── Price.js
    │   ├── SystemSetting.js
    │   ├── TradingFlag.js
    │   ├── User.js
    │   ├── VIPConfig.js
    │   └── index.js
    ├── routes/
    │   ├── admin.js
    │   ├── auth.js
    │   ├── index.js
    │   ├── orders.js
    │   ├── prices.js
    │   ├── trading.js
    │   ├── user.js
    │   └── websocket.js
    ├── services/
    │   ├── auth/
    │   │   ├── hmacService.js
    │   │   ├── jwtService.js
    │   │   └── otpService.js
    │   ├── extension/
    │   │   ├── extensionManager.js
    │   │   └── extensionMonitor.js
    │   ├── notifications/
    │   │   └── smsService.js
    │   ├── order/
    │   │   ├── orderProcessor.js
    │   │   ├── orderQueue.js
    │   │   └── orderValidator.js
    │   ├── payment/
    │   │   └── paymentService.js
    │   ├── pricing/
    │   │   ├── priceCache.js
    │   │   ├── priceCalculator.js
    │   │   ├── priceSelector.js
    │   │   └── tradingAvailabilityService.js
    │   ├── statement/
    │   │   └── statementService.js
    │   ├── trading/
    │   │   └── tradingStatusService.js
    │   ├── vip/
    │   │   └── vipManager.js
    │   └── websocket/
    │       ├── notificationSocket.js
    │       ├── orderSocket.js
    │       ├── orderStatusSocket.js
    │       └── priceSocket.js
    └── utils/
        ├── helpers.js
        ├── logger.js
        └── validators.js
```

### File/Folder Notes (purpose • code type • module)
- `backend/.DS_Store` — macOS metadata • system file • not part of app.
- `backend/.dockerignore` — Docker build exclusions • config • deployment.
- `backend/.env` — environment variables (contains secrets; rotate for prod) • config • runtime.
- `backend/.gitignore` — git ignores for logs/coverage/node_modules • config • repo hygiene.
- `backend/Dockerfile` — multi-stage Node 18 Alpine image • deployment • runtime.
- `backend/README.md` — project overview (Persian) • documentation • product/ops.
- `backend/__tests__/helpers.test.js` — Jest tests for helper utilities • tests • utils.
- `backend/coverage/` — Jest output • generated • tests.
- `backend/data.txt` — sample price API payload • sample data • pricing.
- `backend/docker-compose.yml` — Postgres + Redis services • deployment • infrastructure.
- `backend/logs/` — runtime logs (`combined.log`, `error.log`, `order-status.log`) • generated • observability.
- `backend/node_modules/` — npm dependencies • third-party • runtime.
- `backend/nodemon.json` — dev watcher + env defaults • config • local dev.
- `backend/package.json` — scripts, deps, engines • config • build/runtime.
- `backend/package-lock.json` — lockfile (npm v9, lockfileVersion 3) • config • dependencies.
- `backend/scripts/clearBans.js` — CLI to purge Redis ban keys • script • admin ops.
- `backend/scripts/rapidPriceUpdateTest.js` — WS price update latency tester • script • testing.
- `backend/src/app.js` — app bootstrap, middleware, routes, WS init, background services • entrypoint • core.
- `backend/src/config/constants.js` — domain constants (product types, statuses, fees, timeouts, WS events) • config • domain.
- `backend/src/config/cors.js` — CORS origin parsing/allowlist • config • security.
- `backend/src/config/database.js` — Sequelize setup (Postgres) + sync/test/close • config • data.
- `backend/src/config/redis.js` — Redis clients + key helpers + pub/sub • config • cache/queue.
- `backend/src/config/security.js` — HMAC/JWT/CSRF/password/OTP/rate limits config • config • security.
- `backend/src/config/sms.js` — SMS provider configuration + attribute mapping • config • notifications.
- `backend/src/config/swagger.js` — Swagger spec definition and toggle • config • API docs.
- `backend/src/controllers/adminController.js` — admin endpoints (users/orders/queues/logs/prices/trading/VIP) • controllers • admin.
- `backend/src/controllers/authController.js` — register/login/OTP/token flows • controllers • auth.
- `backend/src/controllers/orderController.js` — order creation/list/status/cancel • controllers • orders.
- `backend/src/controllers/priceController.js` — price retrieval + calculations • controllers • pricing.
- `backend/src/controllers/tradingController.js` — global trading status • controllers • trading.
- `backend/src/controllers/userController.js` — profile, VIP, notifications, statement • controllers • user.
- `backend/src/middleware/auth.js` — JWT auth + role guards • middleware • security.
- `backend/src/middleware/csrf.js` — CSRF token issuance & verification • middleware • security.
- `backend/src/middleware/errorHandler.js` — global error handler + AppError classes • middleware • errors.
- `backend/src/middleware/rateLimiter.js` — Redis-based rate limiting + bans • middleware • security.
- `backend/src/models/Extension.js` — Sequelize model for extensions (not actively used) • model • extensions.
- `backend/src/models/Notification.js` — notifications table • model • notifications.
- `backend/src/models/OTPCode.js` — OTP audit table • model • auth.
- `backend/src/models/Order.js` — orders table • model • orders.
- `backend/src/models/Price.js` — prices table • model • pricing.
- `backend/src/models/SystemSetting.js` — key/value settings • model • config.
- `backend/src/models/TradingFlag.js` — per-product trading enablement • model • trading.
- `backend/src/models/User.js` — users table + password hashing • model • auth/user.
- `backend/src/models/VIPConfig.js` — VIP tier configs • model • VIP.
- `backend/src/models/index.js` — Sequelize model registry + associations • model • data layer.
- `backend/src/routes/admin.js` — admin routes mapping • routes • admin.
- `backend/src/routes/auth.js` — auth routes mapping • routes • auth.
- `backend/src/routes/index.js` — mounts API routes, health/version • routes • core.
- `backend/src/routes/orders.js` — order routes mapping • routes • orders.
- `backend/src/routes/prices.js` — pricing routes mapping • routes • pricing.
- `backend/src/routes/trading.js` — trading status routes mapping • routes • trading.
- `backend/src/routes/user.js` — user routes mapping • routes • user.
- `backend/src/routes/websocket.js` — central WS upgrade handler • routes • realtime.
- `backend/src/services/auth/hmacService.js` — HMAC handshake/signature service • service • security.
- `backend/src/services/auth/jwtService.js` — JWT tokens + refresh revoke • service • auth.
- `backend/src/services/auth/otpService.js` — OTP generation/verify + Redis/DB • service • auth.
- `backend/src/services/extension/extensionManager.js` — extension sessions in Redis • service • extensions.
- `backend/src/services/extension/extensionMonitor.js` — health monitor + auto-close trading • service • trading/ops.
- `backend/src/services/notifications/smsService.js` — IranPayamak/IPPanel SMS • service • notifications.
- `backend/src/services/order/orderProcessor.js` — order create/update/stats + notifications • service • orders.
- `backend/src/services/order/orderQueue.js` — Redis queue + dispatch to extensions • service • orders.
- `backend/src/services/order/orderValidator.js` — order validation + limits • service • orders.
- `backend/src/services/payment/paymentService.js` — payment reference locks • service • payments.
- `backend/src/services/pricing/priceCache.js` — price cache + availability • service • pricing.
- `backend/src/services/pricing/priceCalculator.js` — fee/tax calculations • service • pricing.
- `backend/src/services/pricing/priceSelector.js` — select best price across sources • service • pricing.
- `backend/src/services/pricing/tradingAvailabilityService.js` — per-product trading flags • service • trading.
- `backend/src/services/statement/statementService.js` — account statement generator • service • reporting.
- `backend/src/services/trading/tradingStatusService.js` — global trading status • service • trading.
- `backend/src/services/vip/vipManager.js` — VIP tier calculation + notifications • service • VIP.
- `backend/src/services/websocket/notificationSocket.js` — user WS notifications + pub/sub • service • realtime.
- `backend/src/services/websocket/orderSocket.js` — WS for order execution to extensions • service • realtime.
- `backend/src/services/websocket/orderStatusSocket.js` — WS for order status updates • service • realtime.
- `backend/src/services/websocket/priceSocket.js` — WS for price updates • service • realtime.
- `backend/src/utils/helpers.js` — utility functions (pricing, dates, IDs) • utils • shared.
- `backend/src/utils/logger.js` — Winston logger + helpers • utils • observability.
- `backend/src/utils/validators.js` — express-validator rules • utils • validation.

## 3) Naming Conventions & Code Style
- Folders: lowercase, domain-oriented (`controllers`, `services`, `models`, `routes`).
- Files: camelCase for services/controllers/middleware (`orderController.js`), PascalCase for models (`User.js`).
- Functions: camelCase for methods, PascalCase for classes (`OrderQueueService`).
- Constants: UPPER_SNAKE_CASE (`ORDER_STATUS`, `VIP_TIERS`).
- Routes: `/api/<module>/<action>` with kebab-case for actions (`login-phone`, `queue/status`), path params camelCase (`:orderId`).
- Database: snake_case columns via Sequelize `underscored: true`; table names are plural snake_case.
- Domain enums: product types are lowercase snake_case with `buy_`/`sell_` prefixes (e.g., `buy_full`).

## 4) Domain Model (MOST IMPORTANT)

### Enumerations & Value Objects
- ProductType: `buy_farda`, `buy_full`, `buy_half`, `buy_now`, `buy_oldfull`, `buy_oldhalf`, `buy_oldquarter`, `buy_pasfarda`, `buy_quarter`, `sell_farda`, `sell_full`, `sell_half`, `sell_now`, `sell_oldfull`, `sell_oldhalf`, `sell_oldquarter`, `sell_pasfarda`, `sell_quarter`.
- PriceSource: `site1`…`site5`.
- OrderStatus: `pending`, `processing`, `completed`, `failed`, `cancelled`, `expired`.
- PaymentStatus: `pending`, `paid`, `failed`, `refunded`.
- PaymentMethod: `offline`, `online`, `settle_later`.
- UserRole: `user`, `vip`, `admin`, `super_admin`.
- VIPTier: `bronze`, `silver`, `gold`, `platinum`, `diamond`.

### Entity: User
- Description: trading account with roles, VIP info, limits, and authentication data.
- Fields & types:
  - `id` (int, PK), `username` (string), `password` (string hashed), `full_name` (string?), `phone` (string), `role` (enum), `vip_tier` (enum|null), `vip_discount` (decimal), `user_fee` (decimal), `tax_percent` (decimal|null), `daily_limit` (bigint), `transaction_limit` (bigint), `is_active` (bool), `is_verified` (bool), `email_verified_at` (date|null), `last_login_at` (date|null), `last_login_ip` (string|null), `metadata` (jsonb), `created_at`, `updated_at`.
- Relations: hasMany `Order`.
- Required vs optional: required `username`, `password`, `phone`, `role`; optional `full_name`, `vip_tier`, `tax_percent`, `email_verified_at`, `last_login_*`, `metadata`.
- Validation rules: username 3–50 alphanumeric/underscore; phone matches `^09\d{9}$`; password length 8–128 + uppercase/lowercase/digit (validator + controller reset).
- Example object:
```json
{
  "id": 42,
  "username": "ali_azadi",
  "full_name": "علی آزادی",
  "phone": "09123456789",
  "role": "user",
  "vip_tier": "gold",
  "vip_discount": "0.0050",
  "user_fee": "0.0020",
  "tax_percent": null,
  "daily_limit": 100000000,
  "transaction_limit": 50000000,
  "is_active": true,
  "is_verified": true,
  "last_login_at": "2024-01-02T10:20:30.000Z",
  "last_login_ip": "127.0.0.1",
  "metadata": {},
  "created_at": "2024-01-01T12:00:00.000Z",
  "updated_at": "2024-01-02T10:20:30.000Z"
}
```

### Entity: Order
- Description: a buy/sell trade request, queued and executed by an extension.
- Fields & types: `order_number` (string `ORD-<timestamp>-<rand>`), `user_id` (int FK), `product_type` (enum), `amount` (int), `price_snapshot` (bigint), `base_price` (bigint), `system_fee` (bigint), `user_fee` (bigint), `vip_discount` (bigint), `total_price` (bigint), `website` (string?), `status` (enum), `payment_status` (enum), `message` (text?), `result` (jsonb?), `processed_by_extension` (string?), `processing_started_at` (date?), `completed_at` (date?), `failed_at` (date?), `metadata` (jsonb), timestamps.
- Relations: belongsTo `User`.
- Required vs optional: required fields include `order_number`, `user_id`, `product_type`, `amount`, `price_snapshot`, `base_price`, `total_price`, `status`, `payment_status`; optional `website`, `message`, `result`, `processed_by_extension`, processing timestamps.
- Validation rules: `amount` 1..1000, `product_type` in enum, `order_number` regex.
- Example object:
```json
{
  "id": 123,
  "order_number": "ORD-1700000000000-001",
  "user_id": 42,
  "product_type": "buy_full",
  "amount": 2,
  "price_snapshot": 35000000,
  "base_price": 35000000,
  "system_fee": 175000,
  "user_fee": 70000,
  "vip_discount": 35000,
  "total_price": 35035000,
  "website": "faghihigold.ir",
  "status": "pending",
  "payment_status": "paid",
  "message": null,
  "result": null,
  "processed_by_extension": "ext-simulator-001",
  "processing_started_at": null,
  "completed_at": null,
  "failed_at": null,
  "metadata": {
    "payment_reference": "REF-123456",
    "payment_method": "offline"
  },
  "created_at": "2024-01-02T10:00:00.000Z",
  "updated_at": "2024-01-02T10:00:00.000Z"
}
```

### Entity: Price
- Description: price snapshots per product type + source (stored for history).
- Fields & types: `product_type` (enum), `source` (enum), `value` (bigint), `is_best_price` (bool), `raw_data` (text), `metadata` (jsonb), `scraped_at` (date), `created_at`.
- Relations: none.
- Required vs optional: `product_type`, `source`, `value`, `scraped_at` required.
- Example object:
```json
{
  "id": 10,
  "product_type": "buy_full",
  "source": "site1",
  "value": 35000000,
  "is_best_price": true,
  "raw_data": "{\"site1\":35000000,\"site2\":35100000}",
  "metadata": {"extId": "ext-simulator-001"},
  "scraped_at": "2024-01-02T10:05:00.000Z",
  "created_at": "2024-01-02T10:05:00.000Z"
}
```

### Entity: Extension
- Description: registered/active price/order execution extension (model exists but Redis is primary source).
- Fields & types: `ext_id` (string), `name` (string?), `version` (string?), `status` (enum: active/inactive/suspended), `is_allowed` (bool), `last_seen_at` (date?), `last_heartbeat_at` (date?), `total_orders_processed` (int), `successful_orders` (int), `failed_orders` (int), `average_processing_time` (int?), `metadata` (jsonb).
- Relations: none.
- Example object:
```json
{
  "id": 5,
  "ext_id": "ext-simulator-001",
  "name": "Gold Extension",
  "version": "1.2.3",
  "status": "active",
  "is_allowed": true,
  "last_seen_at": "2024-01-02T10:30:00.000Z",
  "last_heartbeat_at": "2024-01-02T10:30:10.000Z",
  "total_orders_processed": 100,
  "successful_orders": 95,
  "failed_orders": 5,
  "average_processing_time": 8,
  "metadata": {},
  "created_at": "2024-01-01T12:00:00.000Z",
  "updated_at": "2024-01-02T10:30:10.000Z"
}
```

### Entity: VIPConfig
- Description: admin-configured VIP tiers (currently not used in VIP calculation logic).
- Fields & types: `tier` (enum), `min_volume` (bigint), `min_transactions` (int), `discount` (decimal), `benefits` (jsonb), `is_active` (bool).
- Example object:
```json
{
  "id": 1,
  "tier": "gold",
  "min_volume": 2000000000,
  "min_transactions": 200,
  "discount": "0.0050",
  "benefits": {"priority_support": true},
  "is_active": true,
  "created_at": "2024-01-01T12:00:00.000Z",
  "updated_at": "2024-01-02T12:00:00.000Z"
}
```

### Entity: SystemSetting
- Description: key/value configuration stored in DB.
- Fields & types: `key` (string), `value` (text), `type` (enum string/number/boolean/json), `description` (text), `is_public` (bool).
- Example object:
```json
{
  "id": 1,
  "key": "system_fee",
  "value": "0.005",
  "type": "number",
  "description": "کارمزد سیستم",
  "is_public": false,
  "created_at": "2024-01-01T12:00:00.000Z",
  "updated_at": "2024-01-01T12:00:00.000Z"
}
```

### Entity: TradingFlag
- Description: per-product trading enablement flag set by admin.
- Fields & types: `product_type` (enum), `is_enabled` (bool), `reason` (string?), `updated_by` (int?), timestamps.
- Example object:
```json
{
  "id": 1,
  "product_type": "buy_full",
  "is_enabled": true,
  "reason": "normal_trading",
  "updated_by": 1,
  "created_at": "2024-01-01T12:00:00.000Z",
  "updated_at": "2024-01-02T10:00:00.000Z"
}
```

### Entity: Notification
- Description: persisted user notifications (order status, system alerts).
- Fields & types: `user_id` (int), `type` (string), `title` (string), `message` (text), `data` (json), `is_read` (bool), `read_at` (date?).
- Example object:
```json
{
  "id": 99,
  "user_id": 42,
  "type": "ORDER_STATUS",
  "title": "Order Update",
  "message": "وضعیت سفارش #ORD-1700000000000-001: تکمیل شده",
  "data": {"order_id": "ORD-1700000000000-001", "status": "completed"},
  "is_read": false,
  "read_at": null,
  "created_at": "2024-01-02T11:00:00.000Z",
  "updated_at": "2024-01-02T11:00:00.000Z"
}
```

### Entity: OTPCode
- Description: OTP audit trail persisted to DB (primary state stored in Redis).
- Fields & types: `phone` (string), `code` (string), `purpose` (string), `status` (enum sent/verified/expired/failed), `attempts` (int), `resend_count` (int), `expires_at` (date), `verified_at` (date?), `metadata` (jsonb).
- Example object:
```json
{
  "id": 7,
  "user_id": 42,
  "phone": "09123456789",
  "code": "123456",
  "purpose": "login",
  "status": "sent",
  "attempts": 0,
  "resend_count": 1,
  "expires_at": "2024-01-02T10:10:00.000Z",
  "verified_at": null,
  "metadata": {"userId": 42},
  "created_at": "2024-01-02T10:05:00.000Z",
  "updated_at": "2024-01-02T10:05:00.000Z"
}
```

### Domain Object: TradingStatus (stored in SystemSetting key `trading_status`)
- Description: global trading open/close state + next open time.
- Example object:
```json
{
  "isOpen": true,
  "trading_open": true,
  "tradingOpen": true,
  "changedAt": "2024-01-02T10:00:00.000Z",
  "nextOpenAt": null,
  "reason": null
}
```

## 5) Modules & Features (Business Modules)

### Module: Authentication & OTP
- Responsibilities: register/login, OTP verification, issue JWT tokens, CSRF tokens, password resets.
- Routes/endpoints: `/api/auth/*`.
- Internal services: `jwtService`, `otpService`, `csrf` middleware.
- Business rules: OTP TTL 5 min; max attempts/resends; login requires OTP; refresh tokens can be revoked (Redis blacklist).
- Data models: `User`, `OTPCode`.
- Integrations: SMS provider for OTP/login notifications.
- Edge cases: OTP resend cooldown, optional default OTP code for dev, ban checks block login except super_admin.

### Module: Pricing & Market Data
- Responsibilities: ingest prices via extension WebSocket, select best price, cache, compute fees, expose APIs.
- Routes/endpoints: `/api/prices/*`, WS `/ws/prices`.
- Internal services: `priceSelector`, `priceCache`, `priceCalculator`.
- Business rules: buy selects min price, sell selects max; skip update if all sources return zero; price cache TTL 300s; per-product trading flags can disable trading; global trading status can set isAvailable false.
- Data models: `Price` (history), `TradingFlag` (availability).
- Integrations: extension WebSocket price feeds.
- Edge cases: Redis down → in-memory price fallback; stale price returns 404.

### Module: Orders & Execution
- Responsibilities: validate order, lock payment reference, queue, dispatch to extension, update status.
- Routes/endpoints: `/api/orders/*`, WS `/ws/orders` + `/ws/order-status`.
- Internal services: `orderValidator`, `orderQueue`, `orderProcessor`, `paymentService`.
- Business rules: market must be open; per-product trading flag must be enabled; price snapshot within 1% of current; amount 1..1000; per-user daily/transaction limits; duplicate order lock per user; payment reference reused is rejected.
- Data models: `Order`, `Notification`.
- Integrations: extension WebSocket for execution and status updates.
- Edge cases: Redis down → attempt direct dispatch; order processing timeout → fail/expire.

### Module: Trading Availability (Global + Per-Product)
- Responsibilities: global trading open/close and per-product flags.
- Routes/endpoints: `/api/trading/status`, `/api/admin/trading/status`, `/api/admin/trading/flags/*`.
- Internal services: `tradingStatusService`, `tradingAvailabilityService`.
- Business rules: if global trading closed → force `isAvailable=false` on prices; auto-close trading if no healthy extension (optional).
- Data models: `SystemSetting` (global status), `TradingFlag`.

### Module: VIP & Fees
- Responsibilities: compute VIP tier/discount, show progress, admin tier config.
- Routes/endpoints: `/api/user/vip-status`, `/api/user/vip-progress`, `/api/admin/vip/tiers`.
- Internal services: `vipManager`, `priceCalculator`.
- Business rules: VIP tiers based on total volume + transactions (constants in `VIP_REQUIREMENTS`); user fee is total fee; VIP discount reduces user fee; system fee stored for reporting.
- Data models: `User`, `VIPConfig` (admin settings).
- Edge cases: VIPConfig not used by vipManager (constants used instead).

### Module: Notifications & WebSocket
- Responsibilities: push price updates, order updates, user changes; queue notifications if offline; pub/sub across instances.
- Routes/endpoints: WS `/ws/notifications`, `/api/user/notifications`.
- Internal services: `notificationSocket`, Redis pub/sub channels.
- Business rules: price updates batched if burst exceeds threshold; queued notifications drained on API call.
- Data models: `Notification`.
- Integrations: Redis pub/sub.

### Module: User Profile & Statements
- Responsibilities: profile management, limits, stats, account statements.
- Routes/endpoints: `/api/user/*`.
- Internal services: `statementService`, `orderProcessor`.
- Business rules: statements only include completed orders; gold weights map per product.

### Module: Admin & Monitoring
- Responsibilities: manage users, orders, trading, prices, queues, logs, bans.
- Routes/endpoints: `/api/admin/*`.
- Internal services: `orderProcessor`, `orderQueue`, `extensionManager`, `tradingStatusService`, `tradingAvailabilityService`.
- Business rules: admin role required; super admin required for role changes, queue clear, bans, VIP config updates, logs.
- Data models: `User`, `Order`, `SystemSetting`, `VIPConfig`, `Price`, Redis ban keys.

### Module: Extensions & Health Monitoring
- Responsibilities: register active extensions, check health, auto-close/reopen trading.
- Routes/endpoints: `/api/admin/extensions/*`, WS `/ws/prices`, `/ws/orders`, `/ws/order-status`.
- Internal services: `extensionManager`, `extensionMonitor`.
- Business rules: extension inactivity marks health stale; no healthy extensions triggers alert and optional auto-close.

### Module: Rate Limiting & Bans
- Responsibilities: per-route limits, optional ban/blacklist.
- Routes/endpoints: global middleware + `/api/admin/rate-limit/*`.
- Internal services: `rateLimiter` (Redis), `checkBan`.
- Business rules: ban feature toggled by env; account ban can be ignored via `ACCOUNT_BAN_ENABLED=false`.

## 6) API Endpoints (COMPLETE)

### Common Response Shape
- Success: `{ "success": true, "message": "...", "data": <payload> }`
- Error: `{ "success": false, "message": "...", "errors": [ ... ] }`

### Health & Meta
- `GET /api/health`
  - Auth: no
  - Response:
```json
{
  "success": true,
  "message": "API is running",
  "timestamp": "2024-01-02T12:00:00.000Z"
}
```
  - Errors: 500 on unexpected failure
  - Handler: inline in `src/routes/index.js`
  - Services/DB: none

- `GET /api/health/full`
  - Auth: no
  - Response:
```json
{
  "success": true,
  "data": {
    "db": {"connected": true},
    "redis": {"connected": true},
    "websockets": {
      "priceSocket": {"connections": 1, "extensions": ["ext-simulator-001"]},
      "orderSocket": {"connections": 1},
      "orderStatusSocket": {"connections": 1},
      "notificationSocket": {"connections": 4, "connectedUsers": [1,2]}
    },
    "timestamp": "2024-01-02T12:00:00.000Z"
  }
}
```
  - Errors: 500 (`Health check failed`)
  - Handler: inline in `src/routes/index.js`
  - Services/DB: `testConnection()`, `redisClient.ping()`, `getWebSocketStats()`

- `GET /api/version`
  - Auth: no
  - Response:
```json
{
  "success": true,
  "version": "1.0.0",
  "environment": "development"
}
```
  - Handler: inline in `src/routes/index.js`

### Auth
- `POST /api/auth/register`
  - Auth: no
  - Body:
```json
{
  "username": "ali_azadi",
  "password": "StrongPass123",
  "full_name": "علی آزادی",
  "phone": "09123456789"
}
```
  - Response (201):
```json
{
  "success": true,
  "message": "ثبت‌نام انجام شد. کد تأیید به شماره شما ارسال شد",
  "data": {
    "user": {"id": 42, "username": "ali_azadi", "phone": "09123456789", "role": "user"},
    "requires_verification": true
  }
}
```
  - Errors: 400 validation, 409 user exists, 429 OTP rate limit, 500
  - Controller: `authController.register`
  - Services/DB: `User.findOne/create`, `SystemSetting.get(system_fee)`, `otpService.sendOTP`, `notificationSocket.broadcast`

- `POST /api/auth/login`
  - Auth: no
  - Body:
```json
{ "username": "ali_azadi", "password": "StrongPass123" }
```
  - Response:
```json
{
  "success": true,
  "message": "کد تأیید برای ورود ارسال شد",
  "data": {"requires_verification": true, "phone": "09123456789", "is_verified": true}
}
```
  - Errors: 401 invalid credentials, 403 account inactive/banned, 429 rate limit, 500
  - Controller: `authController.login`
  - Services/DB: `User.findOne`, `user.comparePassword`, `otpService.sendOTP`, ban check

- `POST /api/auth/login-phone`
  - Auth: no
  - Body:
```json
{ "phone": "09123456789" }
```
  - Response: same as login
  - Errors: 401 not found, 403 banned/inactive, 429 rate limit, 500
  - Controller: `authController.loginWithPhone`

- `POST /api/auth/verify-otp`
  - Auth: no
  - Body:
```json
{ "phone": "09123456789", "code": "123456", "purpose": "login" }
```
  - Response:
```json
{
  "success": true,
  "message": "ورود با موفقیت انجام شد",
  "data": {
    "user": {"id": 42, "username": "ali_azadi", "role": "user"},
    "accessToken": "<jwt>",
    "refreshToken": "<jwt>",
    "csrfToken": "<csrf>",
    "expiresIn": "12h"
  }
}
```
  - Errors: 400 invalid/expired OTP, 429 too many attempts, 403 banned, 500
  - Controller: `authController.verifyOTP`
  - Services/DB: `otpService.verifyOTP`, `jwtService.generateTokenPair`, `redisOps.setex(CSRF)`, SMS login notification

- `POST /api/auth/logout`
  - Auth: no (requires refresh token in body/cookie)
  - Body:
```json
{ "refreshToken": "<refresh-jwt>" }
```
  - Response:
```json
{ "success": true, "message": "خروج موفقیت‌آمیز بود" }
```
  - Errors: 400 missing/invalid refresh token, 500
  - Controller: `authController.logout`
  - Services/DB: `jwtService.revokeRefreshToken`, `redisOps.del(CSRF)`

- `POST /api/auth/refresh`
  - Auth: no
  - Body:
```json
{ "refreshToken": "<refresh-jwt>" }
```
  - Response:
```json
{ "success": true, "message": "توکن با موفقیت تازه‌سازی شد", "data": {"accessToken": "<jwt>", "expiresIn": "12h"} }
```
  - Errors: 401 invalid/expired token
  - Controller: `authController.refreshToken`
  - Services/DB: `jwtService.refreshAccessToken` (checks blacklist + user)

- `GET /api/auth/me`
  - Auth: yes (JWT)
  - Response:
```json
{
  "success": true,
  "data": {
    "id": 42,
    "username": "ali_azadi",
    "role": "user",
    "is_banned": false,
    "ban_reason": null,
    "ban_until": null
  }
}
```
  - Errors: 401 unauthorized, 404 user not found
  - Controller: `authController.getCurrentUser`

- `GET /api/auth/csrf`
  - Auth: yes
  - Response:
```json
{
  "success": true,
  "data": {"csrfToken": "<csrf>", "expiresIn": 900}
}
```
  - Controller: `authController.getCSRFToken` (after `generateCSRFToken` middleware)

- `POST /api/auth/change-password`
  - Auth: yes
  - Body:
```json
{ "currentPassword": "OldPass123", "newPassword": "NewStrong123" }
```
  - Response:
```json
{ "success": true, "message": "رمز عبور با موفقیت تغییر کرد" }
```
  - Errors: 400 missing, 401 wrong password, 404 user not found
  - Controller: `authController.changePassword`

- `POST /api/auth/forgot-password`
  - Auth: no
  - Body:
```json
{ "identifier": "09123456789" }
```
  - Response:
```json
{ "success": true, "message": "کد بازیابی رمز عبور ارسال شد", "data": {"resetToken": "<jwt>", "expiresIn": "12h"} }
```
  - Errors: 400 missing identifier, 500
  - Controller: `authController.forgotPassword`
  - Services: `jwtService.generatePasswordResetToken`, Redis store, SMS send

- `POST /api/auth/reset-password`
  - Auth: no
  - Body:
```json
{ "token": "<reset-jwt>", "code": "123456", "newPassword": "NewStrong123" }
```
  - Response:
```json
{ "success": true, "message": "رمز عبور با موفقیت بازیابی شد" }
```
  - Errors: 400 invalid/expired, 404 user not found, 500

- `GET /api/auth/verify-email/:token`
  - Auth: no
  - Response:
```json
{ "success": true, "message": "ایمیل با موفقیت تایید شد" }
```
  - Note: placeholder; no token verification logic implemented.

### Prices
- `GET /api/prices`
  - Auth: yes
  - Query: none
  - Response (grouped buy/sell with meta):
```json
{
  "success": true,
  "message": "عملیات موفق",
  "data": [
    {
      "key": "melted_gold",
      "title_fa": "طلای آب‌شده",
      "title_en": "Melted Gold",
      "unit": "IRR",
      "precision": 0,
      "icon": "gold",
      "buy": {
        "source": "site1",
        "value": 45944355,
        "raw": 45944355,
        "timestamp": "2026-01-02T22:52:05.585Z",
        "updatedAt": 1767394325585,
        "isAvailable": false,
        "basePrice": 45944355,
        "systemFee": 0.005,
        "userFee": 0.005,
        "vipDiscount": "0.0000",
        "taxPercent": 0,
        "taxAmount": 0,
        "finalPrice": 46174077
      },
      "sell": { "source": "site3", "value": 52719456, "isAvailable": false }
    }
  ]
}
```
  - Errors: 404 price not available, 500
  - Controller: `priceController.getAllPrices`
  - Services/DB: `priceCache.getAllPrices`, `priceCalculator.calculateFinalPrice`, `SystemSetting.getMultiple`, `tradingStatusService.getStatus`

- `GET /api/prices/:productType`
  - Auth: yes
  - Response:
```json
{
  "success": true,
  "data": {
    "source": "site1",
    "value": 35000000,
    "timestamp": "2024-01-02T10:05:00.000Z",
    "isAvailable": true,
    "basePrice": 35000000,
    "finalPrice": 35122500
  }
}
```
  - Errors: 404 price not available, 400 invalid productType
  - Controller: `priceController.getPrice`

- `GET /api/prices/:productType/calculate`
  - Auth: yes
  - Query: `amount` (default 1)
  - Response:
```json
{
  "success": true,
  "data": {
    "productType": "buy_full",
    "amount": 2,
    "basePrice": 35000000,
    "systemFee": 175000,
    "userFee": 70000,
    "vipDiscount": 35000,
    "taxAmount": 0,
    "finalPricePerUnit": 35035000,
    "totalPrice": 70070000,
    "priceSource": "site1"
  }
}
```
  - Errors: 500 if price not available
  - Controller: `priceController.calculatePrice`

- `GET /api/prices/:productType/sources`
  - Auth: yes
  - Response:
```json
{
  "success": true,
  "data": [
    {"source": "site1", "value": 35000000, "scraped_at": "2024-01-02T10:05:00.000Z"},
    {"source": "site2", "value": 35100000, "scraped_at": "2024-01-02T10:05:00.000Z"}
  ]
}
```
  - Controller: `priceController.getPricesBySources` (`Price.getLatestByProduct`)

- `GET /api/prices/:productType/comparison`
  - Auth: yes
  - Response:
```json
{
  "success": true,
  "data": {
    "prices": [
      {"source": "site1", "value": 35000000},
      {"source": "site2", "value": 35350000}
    ],
    "statistics": {"min": 35000000, "max": 35350000, "avg": 35175000, "spread": 350000, "spreadPercent": 1.0, "count": 2}
  }
}
```
  - Controller: `priceController.comparePrices` (uses `priceSelector.comparePrices`)

### Trading
- `GET /api/trading/status`
  - Auth: no
  - Response:
```json
{
  "success": true,
  "data": {"isOpen": true, "trading_open": true, "tradingOpen": true, "changedAt": "2024-01-02T10:00:00.000Z", "nextOpenAt": null}
}
```
  - Controller: `tradingController.getStatus`
  - Service: `tradingStatusService.getStatus`

### Orders
- `POST /api/orders`
  - Auth: yes + CSRF
  - Body:
```json
{
  "product_type": "buy_full",
  "amount": 2,
  "price_snapshot": 35035000,
  "payment_reference": "REF-123456",
  "website": "faghihigold.ir"
}
```
  - Response (201):
```json
{
  "success": true,
  "message": "سفارش با موفقیت ثبت شد",
  "data": {
    "order_number": "ORD-1700000000000-001",
    "status": "pending",
    "payment_status": "paid",
    "total_price": 70070000
  }
}
```
  - Errors: 400 validation/price unavailable, 403 trading disabled, 409 duplicate/lock, 500
  - Controller: `orderController.createOrder`
  - Services/DB: `priceCache`, `priceCalculator`, `orderValidator`, `orderProcessor`, `orderQueue`, `paymentService`

- `GET /api/orders`
  - Auth: yes
  - Query: `page`, `limit`, `status`
  - Response:
```json
{
  "success": true,
  "data": {
    "orders": [
      {"order_number": "ORD-1700000000000-001", "status": "pending", "total_price": 70070000}
    ],
    "pagination": {"page": 1, "limit": 20, "total": 1, "totalPages": 1}
  }
}
```
  - Controller: `orderController.getUserOrders`

- `GET /api/orders/:orderId`
  - Auth: yes
  - Response:
```json
{
  "success": true,
  "data": {
    "order_number": "ORD-1700000000000-001",
    "status": "pending",
    "user_id": 42
  }
}
```
  - Errors: 404 not found, 403 not owner
  - Controller: `orderController.getOrder`

- `PUT /api/orders/:orderId/cancel`
  - Auth: yes + CSRF
  - Body:
```json
{ "reason": "cancel_by_user" }
```
  - Response:
```json
{ "success": true, "message": "سفارش لغو شد", "data": {"status": "cancelled"} }
```
  - Errors: 400 cannot cancel, 404 not found
  - Controller: `orderController.cancelOrder`

- `GET /api/orders/:orderId/status`
  - Auth: yes
  - Response:
```json
{
  "success": true,
  "data": {
    "order_number": "ORD-1700000000000-001",
    "status": "processing",
    "payment_status": "paid",
    "message": null,
    "created_at": "2024-01-02T10:00:00.000Z",
    "updated_at": "2024-01-02T10:01:00.000Z"
  }
}
```
  - Controller: `orderController.getOrderStatus`

- `GET /api/orders/stats/summary`
  - Auth: yes
  - Response:
```json
{
  "success": true,
  "data": {"total_orders": 10, "total_volume": 123000000, "average_order": 12300000, "completed_orders": 7}
}
```
  - Controller: `orderController.getUserStats`

### User
- `GET /api/user/profile`
  - Auth: yes
  - Response:
```json
{ "success": true, "data": {"id": 42, "username": "ali_azadi", "phone": "09123456789"} }
```
  - Controller: `userController.getProfile`

- `PUT /api/user/profile`
  - Auth: yes + CSRF
  - Body:
```json
{ "full_name": "علی آزادی", "phone": "09123456789" }
```
  - Response:
```json
{ "success": true, "message": "پروفایل با موفقیت به‌روزرسانی شد", "data": {"id": 42, "full_name": "علی آزادی"} }
```
  - Controller: `userController.updateProfile`

- `GET /api/user/vip-status`
  - Auth: yes
  - Response:
```json
{ "success": true, "data": {"tier": "gold", "discount": 0.005, "isVIP": true} }
```

- `GET /api/user/vip-progress`
  - Auth: yes
  - Response:
```json
{
  "success": true,
  "data": {
    "isMaxTier": false,
    "currentTier": "gold",
    "nextTier": "platinum",
    "progress": {"volume": 40.0, "transactions": 25.0, "overall": 32.5}
  }
}
```

- `GET /api/user/statistics`
  - Auth: yes
  - Response: same shape as `/api/orders/stats/summary`

- `GET /api/user/limits`
  - Auth: yes
  - Response:
```json
{ "success": true, "data": {"daily_limit": 100000000, "transaction_limit": 50000000} }
```

- `GET /api/user/orders/recent`
  - Auth: yes
  - Response:
```json
{ "success": true, "data": [{"order_number": "ORD-...", "status": "completed"}] }
```

- `GET /api/user/notifications`
  - Auth: yes
  - Response:
```json
{
  "success": true,
  "data": [
    {"id": 99, "type": "ORDER_STATUS", "message": "...", "is_read": false},
    {"type": "price_changed", "queuedAt": 1700000000000}
  ]
}
```

- `PUT /api/user/notifications/:notificationId/read`
  - Auth: yes + CSRF
  - Response:
```json
{ "success": true, "message": "اعلان به عنوان خوانده شده علامت‌گذاری شد" }
```

- `DELETE /api/user/notifications/:notificationId`
  - Auth: yes + CSRF
  - Response:
```json
{ "success": true, "message": "اعلان حذف شد" }
```

- `GET /api/user/activity`
  - Auth: yes
  - Response (placeholder):
```json
{ "success": true, "data": {"activities": [], "pagination": {"page": 1, "limit": 20, "total": 0, "totalPages": 0}} }
```

- `GET /api/user/statement`
  - Auth: yes
  - Query: `range` (3d/7d/30d/90d), `from`, `to`, `page`, `pageSize`
  - Response:
```json
{
  "success": true,
  "data": {
    "range": "7d",
    "from": "2024-01-01T00:00:00.000Z",
    "to": "2024-01-08T00:00:00.000Z",
    "items": [
      {
        "id": "order-1",
        "documentNumber": "ORD-1700000000000-001",
        "description": "ORD-1700000000000-001 - خرید سکه تمام",
        "goldDebit": 0,
        "goldCredit": 8.133,
        "goldBalance": 8.133,
        "moneyDebit": 70070000,
        "moneyCredit": 0,
        "moneyBalance": -70070000
      }
    ],
    "pagination": {"page": 1, "pageSize": 50, "total": 1, "totalPages": 1, "hasNext": false, "hasPrev": false}
  }
}
```

### Admin (requires JWT + admin role; some require super admin and CSRF)
- `GET /api/admin/orders`
  - Auth: admin
  - Query: `page`, `limit`, `status`, `startDate`, `endDate`
  - Response:
```json
{ "success": true, "data": {"orders": [{"order_number": "ORD-..."}], "pagination": {"page": 1, "limit": 20, "total": 1, "totalPages": 1}} }
```

- `GET /api/admin/orders/:orderId`
  - Auth: admin
  - Response: order detail

- `GET /api/admin/users`
  - Auth: admin
  - Query: `page`, `limit`, `role`, `vip_tier`
  - Response:
```json
{ "success": true, "data": {"users": [{"id": 2, "username": "...", "is_banned": false}], "pagination": {"page": 1, "limit": 20, "total": 1, "totalPages": 1}} }
```

- `GET /api/admin/users/:userId`
  - Auth: admin
  - Response: `{ user: {...}, stats: {...} }`

- `PUT /api/admin/users/:userId/fee`
  - Auth: admin + CSRF
  - Body: `{ "user_fee": 0.003 }`
  - Response: updated user

- `PUT /api/admin/users/:userId/limits`
  - Auth: admin + CSRF
  - Body: `{ "daily_limit": 200000000, "transaction_limit": 80000000 }`
  - Response: updated user

- `PUT /api/admin/users/:userId/role`
  - Auth: super_admin + CSRF
  - Body: `{ "role": "admin" }`
  - Response: updated user

- `PUT /api/admin/users/:userId/status`
  - Auth: admin + CSRF
  - Body: `{ "is_active": false }`
  - Response: updated user

- `POST /api/admin/users/:userId/ban`
  - Auth: super_admin + CSRF
  - Body: `{ "reason": "ADMIN_BAN", "durationMinutes": 60 }`
  - Response: user with `is_banned: true`

- `POST /api/admin/users/:userId/unban`
  - Auth: super_admin + CSRF
  - Response: user with `is_banned: false`

- `GET /api/admin/settings`
  - Auth: admin
  - Response: key/value config map

- `PUT /api/admin/settings`
  - Auth: admin + CSRF
  - Body: `{ "system_fee": 0.005, "vip_discount": 0.001, "tax_percent": 0, "default_daily_limit": 100000000, "default_transaction_limit": 50000000, "AUTO_CLOSE_ON_NO_EXTENSION": true, "NO_EXTENSION_ALERT_COOLDOWN_MINUTES": 10 }`
  - Response: success

- `GET /api/admin/extensions`
  - Auth: admin
  - Response: list of active extension sessions (Redis)

- `GET /api/admin/extensions/:extId`
  - Auth: admin
  - Response: extension session info

- `GET /api/admin/extensions/:extId/health`
  - Auth: admin
  - Response: `{ healthy: true, status: "online", lastActivity: 1700000000000, timeSinceActivity: 2 }`

- `DELETE /api/admin/extensions/:extId`
  - Auth: admin + CSRF
  - Response: success

- `GET /api/admin/monitoring`
  - Auth: super_admin
  - Response: system dashboard summary (users/orders/queue/extensions/recent)

- `GET /api/admin/stats/overview`
  - Auth: admin
  - Response: totals for users/orders/extensions

- `GET /api/admin/stats/orders`
  - Auth: admin
  - Query: `startDate`, `endDate`
  - Response: order status breakdown + totals

- `GET /api/admin/stats/revenue`
  - Auth: admin
  - Query: `startDate`, `endDate`
  - Response: total_system_fee, total_user_fee, total_volume, total_orders

- `GET /api/admin/stats/users`
  - Auth: admin
  - Response: total, new_this_month, vip, regular

- `GET /api/admin/logs`
  - Auth: super_admin
  - Query: `page`, `limit`, `level`
  - Response: `{ logs: [...], pagination: {...} }`

- `POST /api/admin/cache/clear`
  - Auth: admin + CSRF
  - Response: success

- `GET /api/admin/queue/status`
  - Auth: admin
  - Response: `{ isProcessing: true, queueLength: 5, activeExtensions: 1 }`

- `GET /api/admin/queue/items`
  - Auth: admin
  - Query: `page`, `limit`
  - Response: `{ items: [...], pagination: {...} }`

- `GET /api/admin/queue/processing`
  - Auth: admin
  - Query: `page`, `limit`
  - Response: `{ items: [...], pagination: {...} }`

- `POST /api/admin/queue/clear`
  - Auth: super_admin + CSRF
  - Response: success

- `GET /api/admin/rate-limit/bans`
  - Auth: super_admin
  - Response: `{ enabled: true, items: [...] }`

- `POST /api/admin/rate-limit/unban`
  - Auth: super_admin + CSRF
  - Body: `{ "identifier": "ip:1.2.3.4" }`
  - Response: `{ "unbanned": "ip:1.2.3.4" }`

- `GET /api/admin/prices`
  - Auth: admin
  - Response: map of productType -> best_price + sources

- `GET /api/admin/prices/history`
  - Auth: admin
  - Query: `productType`, `hours`, `page`, `limit`, `includeChart`, `chartLimit`
  - Response: `{ items: [...], pagination: {...}, chart?: [...] }`

- `PUT /api/admin/prices/refresh`
  - Auth: admin + CSRF
  - Response: success

- `GET /api/admin/trading/flags`
  - Auth: admin
  - Response: list of product flags with reason/updated_at

- `PUT /api/admin/trading/flags/:productType`
  - Auth: admin + CSRF
  - Body: `{ "is_enabled": true, "reason": "manual_override" }`
  - Response: updated flag

- `GET /api/admin/vip/tiers`
  - Auth: admin
  - Response: list of `VIPConfig` rows

- `PUT /api/admin/vip/tiers`
  - Auth: super_admin + CSRF
  - Body:
```json
{ "tiers": [{"tier": "gold", "min_volume": 2000000000, "min_transactions": 200, "discount": 0.005, "is_active": true}] }
```
  - Response: success

- `GET /api/admin/statement/:userId`
  - Auth: admin
  - Query: `range`, `from`, `to`, `page`, `pageSize`
  - Response: same shape as `/api/user/statement`

- `POST /api/admin/trading/status`
  - Auth: admin + CSRF
  - Body: `{ "isOpen": false, "nextOpenAt": "2024-01-03T09:00:00.000Z" }`
  - Response: updated trading status

### Misc / Docs
- `GET /` → redirects to `/welcome` (HTML)
- `GET /welcome` → static Persian welcome page
- `GET /api-docs` and `GET /api-docs.json` → Swagger UI/spec when `ENABLE_API_DOCS=true` or `NODE_ENV != production`

### WebSocket Channels
- `ws://<host>/ws/prices` (extension → backend)
  - Query params: `extId`, `nonce`, `timestamp`, `signature` (HMAC handshake).
  - Message: `{ "type": "price_update", "timestamp": <ms|iso>, "prices": { "buy_full": {"site1": 35000000} } }`.
  - Optional signature payload: `${extId}|${timestamp}|${JSON.stringify(prices)}`.
  - Server: caches price, emits `price_changed` or `price_batch_changed` to users.

- `ws://<host>/ws/orders` (backend → extension)
  - Query params: same handshake.
  - Server sends: `{ "type": "order_execute", "order": { ... }, "signature": <hmac> }` (signature over order JSON).

- `ws://<host>/ws/order-status` (extension → backend)
  - Query params: same handshake.
  - Message: `{ "type": "order_status_update", "order_id": "ORD-...", "status": "completed", "message": "...", "result": {...} }`.
  - Optional signature payload: `${order_id}|${status}|${message}`.

- `ws://<host>/ws/notifications` (user/client)
  - Query param: `token=<jwt>`.
  - Server sends: `price_changed`, `price_batch_changed`, `order_created`, `order_updated`, `user_updated`, `trading_status_changed` events.

## 7) Authentication & Authorization
- JWT access + refresh tokens (HS256). Access token payload: `id`, `username`, `role`, `vip_tier`.
- Refresh tokens include `type: "refresh"` and `jti` for blacklist in Redis.
- OTP-based verification required for login/register before issuing tokens.
- CSRF tokens stored in Redis (`csrf:<userId>`) and set as cookie + header (`x-csrf-token`); required for state-changing endpoints.
- Roles: `user`, `vip`, `admin`, `super_admin`. Admin routes require `isAdmin`; some require `isSuperAdmin`.
- Extension auth: HMAC handshake with nonce + timestamp; nonces stored in Redis to prevent replay.
- Sample decoded access token:
```json
{ "id": 42, "username": "ali_azadi", "role": "user", "vip_tier": "gold", "iat": 1700000000, "exp": 1700043200 }
```

## 8) Validation, Middlewares & Cross-Cutting Concerns
- Input validation: `express-validator` in `src/utils/validators.js` (register, login, orders, admin updates, trading flags, statements).
- Middleware order (`src/app.js`): Helmet → CORS → compression → JSON/urlencoded parsers → cookie-parser → request logging → trust proxy.
- Rate limiting: Redis-based per-IP/user; stricter for login/OTP/orders/price updates; dev multiplier available.
- CSRF: enforced for non-GET state-changing routes via `verifyCSRFToken`.
- Security headers: Helmet with CSP disabled and crossOriginEmbedderPolicy disabled.
- Logging: Winston with optional file logs; request logging in middleware.
- Caching: Redis price cache (`price:latest`), VIP cache, OTP, CSRF, queue.
- File uploads: none.

## 9) Database Layer Deep Dive
- Database: PostgreSQL with Sequelize (`dialect: postgres`).
- Connection: `src/config/database.js` uses pool (max 20, min 5), optional SSL, statement timeouts.
- Sync strategy: `sequelize.sync({ alter: true })` in dev; `DB_SYNC_ALTER=false` disables alter; no migrations present despite scripts.
- Query patterns: `findOne`, `findAll`, `findAndCountAll`, `count`, `SUM/AVG` aggregates.
- Transactions: `orderProcessor.updateOrderStatus` wraps updates in a transaction.
- Repositories: direct model usage (no repository abstraction).
- Seeds/migrations: scripts exist in package.json (`migrate`, `seed`) but no `migrations/` or `seeds/` files in repo.

## 10) Error Handling & Logging
- Global error handler: `src/middleware/errorHandler.js` maps Sequelize and auth errors to JSON responses.
- Custom errors: `AppError`, `ValidationError`, `UnauthorizedError`, `ForbiddenError`, `NotFoundError`, `ConflictError`.
- Error response format: `{ success:false, message, errors? }`.
- Logging: Winston JSON logs; file logs optional (`logs/error.log`, `logs/combined.log`); order status logs optional (`logs/order-status.log`).
- Uncaught errors: handled in `app.js` with graceful shutdown.

## 11) Configuration & Environment Variables

### Required at Startup
- `JWT_SECRET` — JWT signing secret • required • example: `your-super-secret-jwt-key`
- `HMAC_MASTER_KEY` — HMAC signing key for extensions • required • example: `your-super-secret-hmac-key`
- `ENCRYPTION_KEY` — encryption key for AES-256-GCM • required • example: `your-encryption-key`

### Runtime / Infrastructure
- `APP_ENV` — `local`/`development` vs `host/demo/prod` • optional • example: `local`
- `NODE_ENV` — `development`/`production` • optional • example: `development`
- `PORT` — HTTP port • optional • example: `8081`
- `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`, `DB_SSL` • Postgres local • optional
- `HOST_DB_NAME`, `HOST_DB_USER`, `HOST_DB_PASSWORD`, `HOST_DB_HOST`, `HOST_DB_PORT`, `HOST_DB_SSL` • Postgres hosted • optional
- `DB_POOL_MAX`, `DB_POOL_MIN` • Sequelize pool sizes • optional
- `DB_SYNC_ALTER` — allow Sequelize alter sync • optional • example: `false`
- `REDIS_URL`, `REDIS_HOST`, `REDIS_PORT`, `REDIS_USERNAME`, `REDIS_PASSWORD`, `REDIS_DB` • Redis local • optional
- `HOST_REDIS_URL`, `HOST_REDIS_HOST`, `HOST_REDIS_PORT`, `HOST_REDIS_USERNAME`, `HOST_REDIS_PASSWORD`, `HOST_REDIS_DB` • Redis hosted • optional
- `REDIS_PUBSUB_ENABLED` — enable Redis pub/sub • optional • example: `true`
- `REQUIRE_REDIS` — fail startup if Redis unavailable • optional • example: `true`

### API / CORS / Docs
- `API_VERSION` — API version string • optional • example: `1.0.0`
- `ENABLE_API_DOCS` — enable Swagger UI • optional • example: `false`
- `SWAGGER_BASE_URL` — swagger server URL • optional • example: `https://example.com/api`
- `FRONTEND_URLS` or `CORS_ORIGINS` — allowed origins • optional • example: `http://localhost:3000`
- `CORS_ALLOW_ALL` — allow any origin • optional • example: `false`

### Security / OTP / Rate Limit
- `OTP_CODE_LENGTH`, `OTP_MAX_ATTEMPTS`, `OTP_MAX_RESENDS`, `OTP_RESEND_INTERVAL_SECONDS`, `OTP_MIN_INTERVAL_SECONDS` • optional
- `OTP_DEFAULT_CODE`, `OTP_ALLOW_DEFAULT_CODE`, `OTP_SECURITY_ENABLED` • optional
- `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX_REQUESTS`, `RATE_LIMIT_MAX_LOGIN_ATTEMPTS`, `RATE_LIMIT_MAX_OTP_REQUESTS` • optional
- `RATE_LIMIT_OTP_WINDOW_MS`, `RATE_LIMIT_ORDER_WINDOW_MS`, `RATE_LIMIT_ORDER_MAX_REQUESTS` • optional
- `RATE_LIMIT_PRICE_WINDOW_MS`, `RATE_LIMIT_PRICE_MAX_REQUESTS` • optional
- `RATE_LIMIT_BAN_ENABLED`, `RATE_LIMIT_BAN_TEMP_SECONDS`, `RATE_LIMIT_BAN_PERMANENT_AFTER`, `RATE_LIMIT_BAN_OFFENSE_TTL` • optional
- `RATE_LIMIT_DEV_MULTIPLIER` — increases limits in dev • optional
- `ENABLE_USER_BAN` — enable account ban feature • optional (`0`/`1`)
- `ACCOUNT_BAN_ENABLED` — enforce account bans • optional
- `EXTENSION_IDS` — allowed extension IDs (comma-separated) • optional
- `AUTO_CLOSE_ON_NO_EXTENSION` — auto-close trading if no extension • optional
- `LAST_AUTO_CLOSE_ON_NO_EXTENSION` — SystemSetting key name override • optional
- `NO_EXTENSION_ALERT_COOLDOWN_MINUTES` — admin-configurable cooldown • optional

### Logging / WebSocket
- `LOG_LEVEL` — Winston log level • optional • example: `info`
- `FILE_LOGS_ENABLED` — enable file logging • optional • example: `false`
- `PRICE_LOGS_ENABLED` — enable price logs • optional
- `PRICE_DEBUG_LOGS` — verbose price debug • optional
- `ORDER_STATUS_LOGS_ENABLED` — enable order status file log • optional
- `ORDER_STATUS_LOGS_PATH` — order status log path • optional
- `WS_LOG_USER_UPDATED` / `WS_LOG_USER_ID` — debug user_updated spam • optional
- `INSTANCE_ID` — WebSocket pub/sub origin id • optional

### SMS Integration
- `SMS_ENABLED`, `SMS_PROVIDER` (`iranpayamak`/`ippanel`) • optional
- `SMS_API_KEY`, `SMS_BASE_URL`, `SMS_LINE_NUMBER` • optional
- `SMS_NUMBER_FORMAT`, `SMS_RECIPIENT_FORMAT` • optional
- `SMS_LOGIN_PATTERN_CODE`, `SMS_OTP_PATTERN_CODE` • optional
- `SMS_OTP_PARAM_KEY`, `SMS_OTP_PURPOSE_PARAM_KEY` • optional
- `SMS_LOGIN_ATTRIBUTE_MAP`, `SMS_TIMEZONE`, `SMS_REQUEST_TIMEOUT` • optional

### Script-only Env Vars
- `BACKEND_WS_URL`, `BACKEND_HTTP_URL`, `EXT_ID`, `PRICE_UPDATE_INTERVAL`, `PRICE_UPDATE_ITERATIONS`, `PRICE_UPDATE_TIMEOUT_MS` (used by `scripts/rapidPriceUpdateTest.js`).

### Notes on `.env`
- `.env` contains real-like secrets (DB passwords, SMS API key). Replace for production; do not commit secrets.
- `OTP_CODE_TTL_SECONDS` exists in `.env` but is not read in code (TTL uses `TIMEOUTS.OTP_TTL`).

## 12) Dependencies & Packages

### 12.1 Dependencies
- `express` — HTTP routing and middleware (`src/app.js`).
- `cors` — CORS handling (`src/config/cors.js`).
- `helmet` — security headers (`src/app.js`).
- `compression` — gzip response compression (`src/app.js`).
- `cookie-parser` — parse cookies (`src/app.js`).
- `dotenv` — env loading with `.env`/`.env.local` (`src/app.js`).
- `express-validator` — input validation rules (`src/utils/validators.js`).
- `jsonwebtoken` — JWT auth (`src/middleware/auth.js`, `src/services/auth/jwtService.js`).
- `bcryptjs` — password hashing (`src/models/User.js`, `src/utils/helpers.js`).
- `sequelize` — ORM (`src/config/database.js`, `src/models/*`).
- `pg` / `pg-hstore` — Postgres driver + hstore support (Sequelize).
- `ioredis` — Redis client (`src/config/redis.js`).
- `ws` — WebSocket server/client (`src/services/websocket/*`).
- `swagger-jsdoc` + `swagger-ui-express` — API docs (`src/config/swagger.js`).
- `winston` — structured logging (`src/utils/logger.js`).
- `node-gyp-build` — not referenced directly; likely leftover or transitive.

### 12.2 DevDependencies
- `jest` — unit testing (`__tests__/helpers.test.js`).
- `supertest` — HTTP testing (not used yet).
- `eslint` — linting (`npm run lint`).
- `nodemon` — dev server reload (`npm run dev`).

### 12.3 Risks / Maintenance Notes
- `sequelize.sync({ alter: true })` in dev can be risky if accidentally enabled in prod; prefer migrations.
- `VIPConfig` model exists but VIP calculations use constants (`VIP_REQUIREMENTS`), so admin changes do not affect user discounts.
- Redis is a hard dependency when `REQUIRE_REDIS=true` (startup fails if Redis unavailable).
- Swagger spec diverges from actual routes (e.g., `/prices/:productType/history` exists in spec but not in routes).

## 13) Testing & Quality
- Test framework: Jest (unit tests for helper functions only).
- Coverage output: `coverage/` directory.
- Test commands: `npm test`, `npm run test:watch`.
- Lint commands: `npm run lint`, `npm run lint:fix`.
- Gaps: no integration tests for controllers, Redis, DB models, or WebSocket flows.

## 14) Deployment / Docker / CI
- Dockerfile: multi-stage Node 18 Alpine, installs prod deps, runs `node src/app.js` on port 8080.
- docker-compose: starts `postgres:16` and `redis:7` only; backend app runs separately.
- No CI/CD workflows present in repo.
- Logs: file logs in `backend/logs/` when enabled.

## 15) Rewrite Blueprint Summary (For NestJS Rewrite)

### 15.1 What should be preserved
- Domain rules: price selection (min buy/max sell), order validation (limits + price freshness), OTP/login flow, VIP discounts, trading availability (global + per-product).
- Module boundaries: Auth, Pricing, Orders, Trading, User, Admin, Notifications, Extensions.
- API behavior: response shape, endpoints, status codes, WebSocket channels.

### 15.2 What should be improved (rewrite opportunities)
- Replace `sequelize.sync` with migrations; remove runtime `OTPCode.sync({ alter: true })`.
- Use `VIPConfig` for actual VIP calculations instead of constants.
- Consolidate config and validation into typed DTOs with `class-validator`.
- Split Redis concerns into repositories (OTP, CSRF, queue, bans) with clear interfaces.
- Improve error mapping and add structured error codes.
- Add integration tests for routes, DB, Redis, WebSockets.
- Normalize Swagger spec to match actual route auth and parameters.

### 15.3 Suggested NestJS Modules mapping
- `AuthModule`: controllers for `/auth`, providers for OTP/JWT, Redis OTP repository.
- `UsersModule`: user profile, limits, bans; repository for `User`.
- `OrdersModule`: order creation/status/queue; repository for `Order` + `Notification`.
- `PricingModule`: price cache + calculators + `Price` history repository.
- `TradingModule`: global trading status + per-product flags.
- `VipModule`: VIP tier calculation + `VIPConfig` repository.
- `NotificationsModule`: WS gateway + notification repository.
- `ExtensionsModule`: extension WS gateways + health monitor.
- DTOs: `RegisterDto`, `LoginDto`, `CreateOrderDto`, `UpdateUserFeeDto`, `UpdateTradingStatusDto`, etc.
- Validation: `class-validator` for all request DTOs; pipes for pagination.

### 15.4 Sample Data Summary
- Sample User:
```json
{ "id": 42, "username": "ali_azadi", "phone": "09123456789", "role": "user", "vip_tier": "gold" }
```
- Sample Order:
```json
{ "order_number": "ORD-1700000000000-001", "product_type": "buy_full", "amount": 2, "total_price": 70070000, "status": "pending" }
```
- Sample Price Group (API):
```json
{ "key": "melted_gold", "buy": {"value": 45944355}, "sell": {"value": 52719456} }
```
- Sample Auth login request:
```json
{ "username": "ali_azadi", "password": "StrongPass123" }
```
- Sample OTP verify response:
```json
{ "accessToken": "<jwt>", "refreshToken": "<jwt>", "csrfToken": "<csrf>" }
```
- Sample Trading Status:
```json
{ "isOpen": true, "nextOpenAt": null }
```
