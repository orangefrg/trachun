/** Money amount in minor units is avoided; use decimal strings + ISO currency. */
export type ISOCurrency = "RSD" | string;

export interface Money {
  amount: string;
  currency: ISOCurrency;
}

export type CategoryId = string;

export interface LineItem {
  name: string;
  quantity: string;
  unitPrice?: Money;
  total: Money;
  categoryId?: CategoryId;
  /** Normalized cache key hint */
  cacheKey?: string;
}

export interface ParsedReceipt {
  sourceUrl: string;
  shopName: string;
  shopLocation?: string;
  tin?: string;
  invoiceNumber?: string;
  purchasedAt: string;
  total?: Money;
  items: LineItem[];
  parserVersion: string;
}

export interface CategoryDefinition {
  id: CategoryId;
  label: string;
  description?: string;
}

export interface QrDecodeResponse {
  urls: string[];
  texts?: string[];
}

export interface ClassifyItemsRequest {
  items: { name: string; cacheKey?: string }[];
  categories: CategoryDefinition[];
}

export interface ClassifiedItem {
  name: string;
  categoryId: CategoryId;
}
