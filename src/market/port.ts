/**
 * Market-data port. Adapters (Yahoo unofficial, JSON cache) implement this.
 * Domain types stay vendor-free; HTTP stays out of `src/domain/`.
 */

import type { PricePoint } from "../domain/price-series.js";

export type MarketSource = "yahoo" | "json-cache" | "sample";

export interface MarketQuote {
  last: number;
  previousClose?: number;
  change?: number;
  changePercent?: number;
  currency: string;
  asOf?: string;
}

export interface MarketSeries {
  id: string;
  isin: string;
  currency: string;
  points: PricePoint[];
  source: MarketSource;
  /** Yahoo exchange quotes are delayed (typically 15+ minutes). Sample JSON is not a feed. */
  delayed: boolean;
  fetchedAt?: string;
  vendorSymbol?: string;
  quote?: MarketQuote;
  warning?: string;
}

export interface MarketData {
  getSeries(isin: string): Promise<MarketSeries>;
}

export class MarketDataError extends Error {
  constructor(
    message: string,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = "MarketDataError";
  }
}
