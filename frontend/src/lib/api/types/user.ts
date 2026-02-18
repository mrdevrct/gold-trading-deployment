export interface UserProfile {
  id: number;
  full_name?: string | null;
  username: string;
  phone: string;
  role: "user" | "vip" | "admin" | "super_admin";
  vip_tier: number;
  vip_discount: number;
  user_fee: number;
  daily_purchase_limit: number;           // ← اینو نگه دار
  transaction_limit: number;
  is_active: boolean;
  is_verified: boolean;
  is_banned?: boolean;
  ban_reason?: string | null;
  ban_until?: string | number | null;
  last_login: string | null;
  created_at: string;
  updated_at: string;
}

export interface UpdateProfileRequest {
  username?: string;
  full_name?: string | null;
  phone?: string;
}

export interface VIPStatus {
  current_tier: number;
  tier_name: string;
  discount_percent: number;
  benefits: string[];
  next_tier?: {
    tier: number;
    name: string;
    discount_percent: number;
    requirements: {
      total_orders: number;
      total_amount: number;
    };
  };
}

export interface VIPProgress {
  current_tier: number;
  progress_to_next: {
    orders: {
      current: number;
      required: number;
      percent: number;
    };
    amount: {
      current: number;
      required: number;
      percent: number;
    };
  };
  estimated_upgrade_date?: string;
}

export interface UserStatistics {
  total_orders: number;
  completed_orders: number;
  total_purchase_amount: number;
  total_purchase_value: number;
  average_order_value: number;
  favorite_product: string | null;
  member_since: string;
  last_order_date: string | null;
}

export interface UserLimits {
  daily_limit: number;
  daily_used: number;
  daily_remaining: number;
  transaction_limit: number;
  can_place_order: boolean;
  reset_time: string;
}

export interface UserNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  data?: Record<string, unknown>;
  read: boolean;
  created_at: string;
}

export interface UserActivity {
  id?: string | number;
  type?: string;
  description?: string;
  metadata?: Record<string, unknown>;
  created_at: string;
}

export interface StatementEntry {
  id?: string | number;
  type?: string;
  amount?: number;
  balance?: number;
  description?: string;
  created_at: string;
  [key: string]: unknown;
}

export interface StatementData {
  items: StatementEntry[];
  pagination?: {
    page: number;
    pageSize: number;
    total: number;
    totalPages?: number;
  };
  summary?: Record<string, unknown>;
}
