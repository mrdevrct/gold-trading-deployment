const express = require("express");
const request = require("supertest");

jest.mock("../../src/utils/logger", () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  logError: jest.fn(),
  logOrder: jest.fn(),
}));

jest.mock("../../src/middleware/auth", () => ({
  authenticateToken: (req, _res, next) => {
    req.user = { id: 1, isAdmin: false };
    next();
  },
}));

jest.mock("../../src/middleware/csrf", () => ({
  verifyCSRFToken: (_req, _res, next) => next(),
}));

jest.mock("../../src/middleware/rateLimiter", () => ({
  orderRateLimiter: (_req, _res, next) => next(),
  apiRateLimiter: (_req, _res, next) => next(),
}));

jest.mock("../../src/services/order/orderProcessor", () => ({
  createOrder: jest.fn(),
  getOrder: jest.fn(),
  cancelOrder: jest.fn(),
  getUserOrders: jest.fn(),
  getUserOrderStats: jest.fn(),
}));

jest.mock("../../src/services/order/orderQueue", () => ({
  enqueue: jest.fn(),
  dispatchNow: jest.fn(),
}));

jest.mock("../../src/services/order/orderValidator", () => ({
  validateOrderCreation: jest.fn(),
  validateOrderCancellation: jest.fn(),
}));

jest.mock("../../src/services/pricing/priceCalculator", () => ({
  calculateOrderPrice: jest.fn(),
}));

jest.mock("../../src/services/pricing/priceCache", () => ({
  getPrice: jest.fn(),
}));

jest.mock("../../src/services/payment/paymentService", () => ({
  acquireOrderLock: jest.fn(),
  verifyAndLockPaymentReference: jest.fn(),
  releaseOrderLock: jest.fn(),
  releasePaymentReference: jest.fn(),
}));

jest.mock("../../src/services/vip/vipManager", () => ({}));

jest.mock("../../src/models", () => ({
  User: {
    findByPk: jest.fn(),
  },
  SystemSetting: {
    getMultiple: jest.fn(),
  },
}));

const ordersRoutes = require("../../src/routes/orders");
const orderProcessor = require("../../src/services/order/orderProcessor");
const orderQueue = require("../../src/services/order/orderQueue");
const orderValidator = require("../../src/services/order/orderValidator");
const priceCalculator = require("../../src/services/pricing/priceCalculator");
const priceCache = require("../../src/services/pricing/priceCache");
const paymentService = require("../../src/services/payment/paymentService");
const { User, SystemSetting } = require("../../src/models");

const makeOrder = (overrides = {}) => ({
  order_number: "ORD-1700000000000-001",
  user_id: 1,
  status: "pending",
  payment_status: "paid",
  message: null,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  toJSON: jest.fn(() => ({
    order_number: "ORD-1700000000000-001",
    user_id: 1,
    user: { id: 1, password: "hashed", username: "ali" },
  })),
  ...overrides,
});

const makeUser = (overrides = {}) => ({
  id: 1,
  role: "user",
  full_name: "Ali Test",
  isSuperAdmin: jest.fn(() => false),
  ...overrides,
});

describe("route-level orders controller", () => {
  let app;

  beforeEach(() => {
    jest.clearAllMocks();
    app = express();
    app.use(express.json());
    app.use("/api/orders", ordersRoutes);

    User.findByPk.mockResolvedValue(makeUser());
    SystemSetting.getMultiple.mockResolvedValue({
      system_fee: 0.005,
      tax_percent: 0,
    });
    priceCache.getPrice.mockResolvedValue({ value: 1000000, isAvailable: true });
    paymentService.acquireOrderLock.mockResolvedValue(true);
    paymentService.verifyAndLockPaymentReference.mockResolvedValue({ valid: true });
    paymentService.releaseOrderLock.mockResolvedValue(true);
    paymentService.releasePaymentReference.mockResolvedValue(true);
    priceCalculator.calculateOrderPrice.mockResolvedValue({
      totalPrice: 1010000,
      finalPricePerUnit: 1010000,
      basePrice: 1000000,
      systemFee: 5000,
      userFee: 5000,
      vipDiscount: 0,
    });
    orderValidator.validateOrderCreation.mockResolvedValue({
      valid: true,
      errors: [],
    });
    orderQueue.enqueue.mockResolvedValue(true);
    orderQueue.dispatchNow.mockResolvedValue(false);
    orderProcessor.createOrder.mockResolvedValue(makeOrder());
    orderProcessor.getOrder.mockResolvedValue(makeOrder());
    orderProcessor.cancelOrder.mockResolvedValue(
      makeOrder({ status: "cancelled" })
    );
  });

  it("POST /api/orders returns 400 when price is unavailable", async () => {
    priceCache.getPrice.mockResolvedValue(null);

    const res = await request(app).post("/api/orders").send({
      product_type: "buy_full",
      amount: 1,
      price_snapshot: 1000000,
      payment_reference: "PAYREF1",
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(paymentService.acquireOrderLock).not.toHaveBeenCalled();
  });

  it("POST /api/orders returns 409 when order lock is not acquired", async () => {
    paymentService.acquireOrderLock.mockResolvedValue(false);

    const res = await request(app).post("/api/orders").send({
      product_type: "buy_full",
      amount: 1,
      price_snapshot: 1000000,
      payment_reference: "PAYREF1",
    });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
  });

  it("POST /api/orders releases lock and payment reference when validation fails after payment lock", async () => {
    orderValidator.validateOrderCreation.mockResolvedValue({
      valid: false,
      errors: [{ field: "amount", message: "invalid" }],
    });

    const res = await request(app).post("/api/orders").send({
      product_type: "buy_full",
      amount: 1,
      price_snapshot: 1000000,
      payment_reference: "PAYREF1",
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(paymentService.releaseOrderLock).toHaveBeenCalledWith(1);
    expect(paymentService.releasePaymentReference).toHaveBeenCalledWith("PAYREF1");
  });

  it("POST /api/orders creates order successfully when queue enqueue succeeds", async () => {
    const res = await request(app).post("/api/orders").send({
      product_type: "buy_full",
      amount: 1,
      price_snapshot: 1000000,
      payment_reference: "PAYREF1",
      website: "my-site",
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(orderProcessor.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        product_type: "buy_full",
        payment_status: "paid",
      }),
      expect.objectContaining({ id: 1 })
    );
    expect(orderQueue.enqueue).toHaveBeenCalled();
    expect(paymentService.releaseOrderLock).toHaveBeenCalledWith(1);
  });

  it("POST /api/orders falls back to dispatchNow when enqueue fails", async () => {
    orderQueue.enqueue.mockResolvedValue(false);
    orderQueue.dispatchNow.mockResolvedValue(false);

    const res = await request(app).post("/api/orders").send({
      product_type: "buy_full",
      amount: 1,
      price_snapshot: 1000000,
      payment_reference: "PAYREF1",
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toContain("ارسال به اکستنشن/صف");
    expect(orderQueue.dispatchNow).toHaveBeenCalled();
  });

  it("POST /api/orders accepts decimal amount for gold products", async () => {
    const res = await request(app).post("/api/orders").send({
      product_type: "buy_farda",
      amount: 0.04290564861230582,
      price_snapshot: 1000000,
      payment_reference: "offline",
      website: "site4",
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(priceCalculator.calculateOrderPrice).toHaveBeenCalledWith(
      "buy_farda",
      0.04290564861230582,
      expect.any(Object),
      expect.any(Object)
    );
    expect(orderProcessor.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        product_type: "buy_farda",
        amount: 0.04290564861230582,
      }),
      expect.any(Object)
    );
  });

  it("POST /api/orders rejects decimal amount for coin products", async () => {
    const res = await request(app).post("/api/orders").send({
      product_type: "buy_full",
      amount: 1.25,
      price_snapshot: 1000000,
      payment_reference: "offline",
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(orderProcessor.createOrder).not.toHaveBeenCalled();
  });

  it("GET /api/orders/:orderId returns 403 for non-owner non-admin user", async () => {
    orderProcessor.getOrder.mockResolvedValue(makeOrder({ user_id: 22 }));

    const res = await request(app).get("/api/orders/ORD-1700000000000-001");

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it("GET /api/orders/:orderId returns sanitized order data", async () => {
    orderProcessor.getOrder.mockResolvedValue(makeOrder());

    const res = await request(app).get("/api/orders/ORD-1700000000000-001");

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.password).toBeUndefined();
  });

  it("PUT /api/orders/:orderId/cancel returns 400 when cancellation validation fails", async () => {
    orderValidator.validateOrderCancellation.mockReturnValue({
      valid: false,
      errors: [{ field: "status", message: "not allowed" }],
    });

    const res = await request(app)
      .put("/api/orders/ORD-1700000000000-001/cancel")
      .send({ reason: "user request" });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it("PUT /api/orders/:orderId/cancel cancels order successfully", async () => {
    orderValidator.validateOrderCancellation.mockReturnValue({
      valid: true,
      errors: [],
    });

    const res = await request(app)
      .put("/api/orders/ORD-1700000000000-001/cancel")
      .send({ reason: "user request" });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(orderProcessor.cancelOrder).toHaveBeenCalledWith(
      "ORD-1700000000000-001",
      1,
      "user request"
    );
  });

  it("GET /api/orders/:orderId/status returns status payload for owner", async () => {
    orderProcessor.getOrder.mockResolvedValue(
      makeOrder({
        status: "processing",
        payment_status: "paid",
        message: "in progress",
      })
    );

    const res = await request(app).get(
      "/api/orders/ORD-1700000000000-001/status"
    );

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual(
      expect.objectContaining({
        order_number: "ORD-1700000000000-001",
        status: "processing",
        payment_status: "paid",
      })
    );
  });
});
