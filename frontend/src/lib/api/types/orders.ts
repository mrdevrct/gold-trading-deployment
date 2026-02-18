export type OrderStatus =
  | "pending"
  | "processing"
  | "completed"
  | "failed"
  | "cancelled";

export type PaymentStatus = "pending" | "paid" | "refunded";

export interface Order {
  id: number;
  order_number: string;
  user_id: number;
  product_type: string;
  amount: number;
  base_price: number;
  system_fee: number;
  user_fee: number;
  vip_discount: number;
  total_price: number;
  website: string;
  status: OrderStatus;
  payment_status: PaymentStatus;
  payment_reference?: string;
  message?: string;
  result?: string;
  processed_by_extension?: string;
  created_at: string;
  updated_at: string;
  completed_at?: string;
  failed_at?: string;
}

export interface CreateOrderRequest {
  product_type: string;
  amount: number;
  price_snapshot: number;
  website: string;
  payment_reference?: string;
}

export interface OrdersFilter {
  status?: OrderStatus;
  payment_status?: PaymentStatus;
  product_type?: string;
  from_date?: string;
  to_date?: string;
  page?: number;
  limit?: number;
  sort_by?: string;
  sort_order?: "asc" | "desc";
}

export interface OrderStats {
  total_orders: number;
  completed_orders: number;
  failed_orders: number;
  pending_orders: number;
  total_amount: number;
  total_value: number;
  success_rate: number;
}

export interface OrderStatusResponse {
  order_id: number;
  order_number: string;
  status: OrderStatus;
  payment_status: PaymentStatus;
  message?: string;
  result?: string;
  updated_at: string;
}
