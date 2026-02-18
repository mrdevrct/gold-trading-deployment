export type WsEventType =
  | "connected"
  | "heartbeat"
  | "price_changed"
  | "price_batch_changed"
  | "trading_status_changed"
  | "global_trading_status_changed"
  | "product_trading_status_changed"
  | "order_updated"
  | "user_created"
  | "user_updated"
  | "system_alert"
  | "notification"
  | string;

export type WsStatus = "idle" | "connecting" | "connected" | "disconnected" | "error";

export type PriceChangedPayload = {
  productType?: string;
  product_type?: string;
  price: number;
  timestamp?: number;
  isAvailable?: boolean;
  tradingOpen?: boolean;
  trading_open?: boolean;
  tradingOpenGlobal?: boolean;
  trading_open_global?: boolean;
  source?: string;
  raw_data?: Record<string, unknown> | string | null;
};

export type TradingStatusPayload = {
  tradingOpen?: boolean;
  trading_open?: boolean;
  isOpen?: boolean;
  is_open?: boolean;
  nextOpenAt?: string | null;
  changedAt?: string | null;
  reason?: string | null;
};

export type ProductTradingStatusPayload = {
  productType?: string;
  product_type?: string;
  tradingOpen?: boolean;
  trading_open?: boolean;
  reason?: string | null;
  updatedBy?: string | null;
  timestamp?: number;
};

export type OrderUpdatedPayload = {
  notification_id?: number;
  title?: string;
  message?: string;
  order_id?: number;
  status?: string;
  [key: string]: unknown;
};

export type UserUpdatedPayload = {
  userId?: number;
  id?: number;
  username?: string;
  full_name?: string;
  fullName?: string;
  phone?: string;
  role?: string;
  is_active?: boolean;
  is_verified?: boolean;
  is_banned?: boolean;
  ban_reason?: string | null;
  ban_until?: number | string | null;
  daily_limit?: number | null;
  transaction_limit?: number | null;
  updatedBy?: number | null;
  source?: string;
  [key: string]: unknown;
};

export type WsMessage =
  | { type: "connected"; message?: string; timestamp?: number }
  | { type: "heartbeat"; timestamp?: number }
  | { type: "price_changed"; event?: string; seq?: number; data: PriceChangedPayload }
  | { type: "price_batch_changed"; event?: string; seq?: number; data: { products: PriceChangedPayload[]; tradingOpenGlobal?: boolean; trading_open_global?: boolean } }
  | { type: "trading_status_changed"; event?: string; data: TradingStatusPayload }
  | { type: "global_trading_status_changed"; event?: string; data: TradingStatusPayload }
  | { type: "product_trading_status_changed"; event?: string; data: ProductTradingStatusPayload }
  | { type: "order_updated"; event?: string; data: OrderUpdatedPayload; timestamp?: number }
  | { type: "order_created"; event?: string; data?: Record<string, unknown>; timestamp?: number }
  | { type: "user_created"; event?: string; data?: Record<string, unknown>; timestamp?: number }
  | { type: "user_updated"; event?: string; data?: UserUpdatedPayload; timestamp?: number }
  | { type: "system_alert"; event?: string; data?: Record<string, unknown>; timestamp?: number }
  | { type: WsEventType; [key: string]: unknown };

export type NotificationListener = (msg: WsMessage) => void;
