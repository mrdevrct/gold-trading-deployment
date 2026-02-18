export interface PriceQuote {
  source?: string;
  value?: number;
  raw?: number;
  timestamp?: string;
  updatedAt?: number;
  isAvailable?: boolean;
  tradingOpen?: boolean;
  tradingOpenGlobal?: boolean;
  basePrice?: number;
  systemFee?: number;
  userFee?: number | string;
  vipDiscount?: number | string;
  taxPercent?: number | string;
  taxAmount?: number;
  finalPrice?: number | null;
}

export interface PriceCalculation {
  productType?: string;
  amount?: number;
  basePrice?: number;
  systemFee?: number;
  userFee?: number;
  vipDiscount?: number;
  finalPrice?: number;
  [key: string]: unknown;
}

export interface PriceHistoryPoint {
  price: number;
  timestamp: string;
  source?: string;
}

export interface SourcePrice {
  source: string;
  price: number;
  timestamp?: string;
}

export interface PriceMeta {
  key: string;
  title_fa: string;
  title_en: string;
  unit: string;
  precision: number;
  icon: string;
}

export interface PriceItem extends PriceMeta {
  buy?: PriceQuote;
  sell?: PriceQuote;
}

export type PriceList = PriceItem[];
