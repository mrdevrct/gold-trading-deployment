import { useCallback, useMemo, useState } from "react";

import { extractErrorMessage, type ApiClientError } from "@/lib/api/client";
import { ordersApi, type Order, type OrderStatus } from "@/lib/api/endpoints";
import {
  getProductLabel,
  type TransactionStatus,
} from "@/lib/constants/products";

export type OrderRow = {
  id: string;
  productType: string;
  productLabel: string;
  amount: number;
  totalPrice: number;
  status: TransactionStatus;
  createdAt: string;
};

type FetchParams = {
  status?: OrderStatus;
  productType?: string;
};

export default function useOrdersData() {
  const [rawOrders, setRawOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchOrders = useCallback(
    async ({ status, productType }: FetchParams): Promise<Order[]> => {
      setLoading(true);
      setError(null);
      try {
        const res = await ordersApi.getAll({
          page: 1,
        limit: 100,
        status,
        product_type: productType,
      });

      const payload = res?.data ?? {};
      const orders = Array.isArray((payload as { orders?: Order[] }).orders)
        ? (payload as { orders?: Order[] }).orders
        : Array.isArray((payload as { items?: Order[] }).items)
        ? (payload as { items?: Order[] }).items
        : [];

      setRawOrders((orders || []) as Order[]);

      if (!res?.success && !(orders && orders.length)) {
        setError("دریافت سفارش‌ها ناموفق بود.");
      }

      return orders as Order[];
    } catch (err) {
      setRawOrders([]);
      setError(extractErrorMessage(err as ApiClientError));
      return [];
    } finally {
      setLoading(false);
    }
    },
    []
  );

  const orders: OrderRow[] = useMemo(
    () =>
      rawOrders.map((order) => ({
        id: order.order_number || String(order.id),
        productType: order.product_type,
        productLabel: getProductLabel(order.product_type),
        amount: Number(order.amount) || 0,
        totalPrice: Number(order.total_price) || 0,
        status: (order.status as TransactionStatus) || "pending",
        createdAt: order.created_at || order.updated_at || new Date().toISOString(),
      })),
    [rawOrders]
  );

  return { orders, rawOrders, loading, error, fetchOrders };
}
