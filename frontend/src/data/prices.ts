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
  userFee?: string | number;
  vipDiscount?: string | number;
  taxPercent?: number | string;
  taxAmount?: number;
  finalPrice?: number | null;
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

export type PriceResponse = PriceItem[];

export const guestPrices: PriceResponse = [];
export const authenticatedPrices: PriceResponse = [];
export const prices = guestPrices;
