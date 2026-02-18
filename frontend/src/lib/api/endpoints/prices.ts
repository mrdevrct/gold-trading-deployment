/**
 * Prices API
 * متدهای مربوط به قیمت‌ها
 */

import type { ApiResponse } from "@/types";

import type {
  PriceCalculation,
  PriceList,
  PriceQuote,
  SourcePrice,
} from "../types/prices";
import apiClient from "../client";

export const pricesApi = {
  /**
   * دریافت همه قیمت‌ها
   * GET /api/prices
   */
  getAll: async (): Promise<ApiResponse<PriceList>> => {
    const response = await apiClient.get<ApiResponse<PriceList>>("/prices");
    return response.data;
  },

  /**
   * دریافت قیمت یک محصول
   * GET /api/prices/:productType
   */
  getByProduct: async (
    productType: string
  ): Promise<ApiResponse<PriceQuote>> => {
    const response = await apiClient.get<ApiResponse<PriceQuote>>(
      `/prices/${productType}`
    );
    return response.data;
  },

  /**
   * محاسبه قیمت با کارمزدها
   * GET /api/prices/:productType/calculate
   */
  calculate: async (
    productType: string,
    params?: { amount?: number }
  ): Promise<ApiResponse<PriceCalculation>> => {
    const response = await apiClient.get<ApiResponse<PriceCalculation>>(
      `/prices/${productType}/calculate`,
      { params }
    );
    return response.data;
  },

  /**
   * قیمت‌ها بر اساس منبع
   * GET /api/prices/:productType/sources
   */
  getSources: async (
    productType: string
  ): Promise<ApiResponse<SourcePrice[]>> => {
    const response = await apiClient.get<ApiResponse<SourcePrice[]>>(
      `/prices/${productType}/sources`
    );
    return response.data;
  },

  /**
   * مقایسه قیمت بین منابع
   * GET /api/prices/:productType/comparison
   */
  compareSources: async (
    productType: string
  ): Promise<ApiResponse<Record<string, unknown>>> => {
    const response = await apiClient.get<ApiResponse<Record<string, unknown>>>(
      `/prices/${productType}/comparison`
    );
    return response.data;
  },
};

export type {
  PriceCalculation,
  PriceList,
  PriceQuote,
  SourcePrice,
} from "../types/prices";

export default pricesApi;
