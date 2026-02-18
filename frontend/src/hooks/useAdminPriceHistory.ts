"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import adminApi, { type PriceHistoryEntry } from "@/lib/api/admin";
import { extractErrorMessage, type ApiClientError } from "@/lib/api/client";

interface UseAdminPriceHistoryResult {
  tableData: PriceHistoryEntry[];
  chartData: PriceHistoryEntry[];
  loading: boolean;
  paginationLoading: boolean;
  error: string | null;
  hours: number;
  setHours: (hours: number) => void;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  refresh: (productType?: string, nextHours?: number, page?: number) => Promise<void>;
  setPage: (page: number) => void;
}

export default function useAdminPriceHistory(
  productType: string,
  defaultHours = 24,
  defaultLimit = 20
): UseAdminPriceHistoryResult {
  const [tableData, setTableData] = useState<PriceHistoryEntry[]>([]);
  const [chartData, setChartData] = useState<PriceHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [paginationLoading, setPaginationLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hours, setHours] = useState<number>(defaultHours);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: defaultLimit,
    total: 0,
    totalPages: 1,
  });

  // Track abort controller for request cancellation
  const abortControllerRef = useRef<AbortController | null>(null);
  // Track debounce timeout for rapid clicks
  const debounceTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  // Track current product/hours to avoid stale closures
  const currentParamsRef = useRef({ productType, hours, limit: defaultLimit });

  // Update current params ref when they change
  useEffect(() => {
    currentParamsRef.current = { productType, hours, limit: pagination.limit };
  }, [productType, hours, pagination.limit]);

  const fetchData = useCallback(
    async (
      targetProduct: string,
      targetHours: number,
      page: number,
      limit: number,
      includeChart: boolean,
      isPagination: boolean
    ) => {
      // Cancel previous request if exists
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }

      // Create new abort controller
      abortControllerRef.current = new AbortController();

      const loadingSetter = isPagination ? setPaginationLoading : setLoading;
      loadingSetter(true);
      setError(null);

      try {
        const res = await adminApi.getPriceHistory(targetProduct, {
          hours: targetHours,
          page,
          limit,
          includeChart,
        });

        // Check if request was aborted
        if (abortControllerRef.current?.signal.aborted) {
          return;
        }

        if (res.success && res.data) {
          const payload = res.data;
          const pag = (payload as { pagination?: UseAdminPriceHistoryResult["pagination"] }).pagination;

          const items = (payload as { items?: PriceHistoryEntry[] }).items || [];
          setTableData(items);

          const chart = (payload as { chart?: PriceHistoryEntry[] }).chart;
          if (chart) {
            setChartData(
              [...chart].sort(
                (a, b) =>
                  new Date(a.scraped_at).getTime() - new Date(b.scraped_at).getTime()
              )
            );
          } else if (includeChart) {
            setChartData(
              [...items].sort(
                (a, b) =>
                  new Date(a.scraped_at).getTime() - new Date(b.scraped_at).getTime()
              )
            );
          }

          // Update pagination state from server response
          if (pag) {
            const totalPages =
              pag.totalPages || (pag as unknown as { total_pages?: number })?.total_pages || 1;
            setPagination({
              page: pag.page || page,
              limit: pag.limit || limit,
              total: pag.total || 0,
              totalPages: Math.max(totalPages, 1),
            });
          } else {
            setPagination((prev) => ({
              ...prev,
              page,
              total: items.length || 0,
              totalPages: 1,
            }));
          }
        } else {
          setTableData([]);
          setError(res.message || "دریافت تاریخچه قیمت ناموفق بود.");
          setPagination((prev) => ({ ...prev, total: 0, totalPages: 1 }));
        }
      } catch (err) {
        // Only handle error if request wasn't aborted
        if (!(err instanceof Error && err.name === "AbortError")) {
          setTableData([]);
          setError(extractErrorMessage(err as ApiClientError));
          setPagination((prev) => ({ ...prev, total: 0, totalPages: 1 }));
        }
      } finally {
        loadingSetter(false);
        abortControllerRef.current = null;
      }
    },
    []
  );

  const refresh = useCallback(
    async (pt?: string, nextHours?: number, page?: number) => {
      const targetProduct = pt || currentParamsRef.current.productType;
      const targetHours = nextHours ?? currentParamsRef.current.hours;
      const targetPage = page ?? pagination.page;

      if (!targetProduct) return;

      await fetchData(
        targetProduct,
        targetHours,
        targetPage,
        currentParamsRef.current.limit,
        true,
        false
      );
    },
    [fetchData, pagination.page]
  );

  // Initial load when productType or hours change
  useEffect(() => {
    if (!productType) return;

    // Reset to page 1 and fetch with chart
    fetchData(productType, hours, 1, pagination.limit, true, false);
  }, [productType, hours, pagination.limit, fetchData]);

  // Debounced page change handler
  const setPage = useCallback(
    (nextPage: number) => {
      // Clear existing debounce timeout
      if (debounceTimeoutRef.current) {
        clearTimeout(debounceTimeoutRef.current);
      }

      const safePage = Math.max(1, Math.min(nextPage, pagination.totalPages || 1));

      // Ignore if already on this page or if currently loading
      if (safePage === pagination.page || paginationLoading) {
        return;
      }

      // Debounce rapid clicks (300ms)
      debounceTimeoutRef.current = setTimeout(() => {
        fetchData(
          currentParamsRef.current.productType,
          currentParamsRef.current.hours,
          safePage,
          currentParamsRef.current.limit,
          false,
          true
        );
      }, 300);
    },
    [fetchData, pagination.page, pagination.totalPages, paginationLoading]
  );

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      if (debounceTimeoutRef.current) {
        clearTimeout(debounceTimeoutRef.current);
      }
    };
  }, []);

  return {
    tableData,
    chartData,
    loading,
    paginationLoading,
    error,
    hours,
    setHours,
    pagination,
    refresh,
    setPage,
  };
}
