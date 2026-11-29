/**
 * Unofficial Yahoo Finance chart adapter. No API key.
 *
 * Uses `query1`/`query2` v8 chart (daily bars). Not a licensed feed: expect
 * delayed quotes, rate limits, and occasional 401/429. See README ADR-9.
 */

import { parsePriceSeries } from "../domain/price-series.js";
import { MarketDataError, type MarketData, type MarketSeries } from "./port.js";
import { yahooSymbolForIsin } from "./symbols.js";

const CHART_HOSTS = [
  "https://query1.finance.yahoo.com",
  "https://query2.finance.yahoo.com",
] as const;

const DEFAULT_UA = "Mozilla/5.0";

export interface YahooMarketDataOptions {
  fetch?: typeof fetch;
  range?: string;
  timeoutMs?: number;
  userAgent?: string;
  symbolForIsin?: (isin: string) => string | undefined;
}

interface YahooChartMeta {
  currency?: string;
  symbol?: string;
  instrumentType?: string;
  regularMarketPrice?: number;
  regularMarketChangePercent?: number;
  chartPreviousClose?: number;
  regularMarketTime?: number;
  gmtoffset?: number;
  priceHint?: number;
}

interface YahooChartResult {
  meta?: YahooChartMeta;
  timestamp?: number[];
  indicators?: { quote?: Array<{ close?: Array<number | null> }> };
}

interface YahooChartBody {
  chart?: { result?: YahooChartResult[] | null; error?: { description?: string } | null };
}

export function parseYahooChart(isin: string, symbol: string, body: unknown): MarketSeries {
  if (body === null || typeof body !== "object") {
    throw new MarketDataError("Yahoo chart response is not an object");
  }
  const chart = (body as YahooChartBody).chart;
  if (chart?.error?.description) {
    throw new MarketDataError(`Yahoo chart error: ${chart.error.description}`);
  }
  const result = chart?.result?.[0];
  if (!result) {
    throw new MarketDataError(`Yahoo chart returned no result for ${symbol}`);
  }
  const meta = result.meta ?? {};
  if (meta.instrumentType && meta.instrumentType !== "ETF") {
    throw new MarketDataError(
      `Yahoo symbol ${symbol} is ${meta.instrumentType}, not an ETF (v1 is ETFs/ISINs only)`,
    );
  }

  const timestamps = result.timestamp ?? [];
  const closes = result.indicators?.quote?.[0]?.close ?? [];
  const gmtOffset = typeof meta.gmtoffset === "number" ? meta.gmtoffset : 0;
  const hint = Number.isInteger(meta.priceHint) ? (meta.priceHint as number) : 2;

  const points: Array<{ date: string; close: number }> = [];
  const seen = new Set<string>();
  for (let i = 0; i < timestamps.length; i += 1) {
    const ts = timestamps[i];
    const rawClose = closes[i];
    if (typeof ts !== "number" || typeof rawClose !== "number" || !Number.isFinite(rawClose) || rawClose <= 0) {
      continue;
    }
    const { currency: _ccy, price } = normalizeQuotedPrice(meta.currency ?? "USD", rawClose);
    const date = barDate(ts, gmtOffset);
    if (seen.has(date)) continue;
    seen.add(date);
    points.push({ date, close: roundPrice(price, hint) });
  }
  if (points.length === 0) {
    throw new MarketDataError(`Yahoo chart for ${symbol} had no usable daily closes`);
  }

  const lastClose = points.at(-1)!.close;
  const quoted = normalizeQuotedPrice(
    meta.currency ?? "USD",
    typeof meta.regularMarketPrice === "number" ? meta.regularMarketPrice : lastClose,
  );
  const currency = quoted.currency;
  const last = roundPrice(quoted.price, hint);
  // `chartPreviousClose` is the close *before the requested range*, not yesterday.
  // Prefer Yahoo's daily percent; otherwise the previous daily bar.
  const priorBar = points.at(-2)?.close;
  let previousClose: number | undefined;
  let change: number | undefined;
  let changePercent: number | undefined;
  if (typeof meta.regularMarketChangePercent === "number" && Number.isFinite(meta.regularMarketChangePercent)) {
    changePercent = roundPrice(meta.regularMarketChangePercent, 3);
    previousClose = roundPrice(last / (1 + changePercent / 100), hint);
    change = roundPrice(last - previousClose, hint);
  } else if (typeof priorBar === "number") {
    previousClose = priorBar;
    change = roundPrice(last - previousClose, hint);
    changePercent = roundPrice((last / previousClose - 1) * 100, 3);
  }
  const asOf =
    typeof meta.regularMarketTime === "number"
      ? new Date(meta.regularMarketTime * 1000).toISOString()
      : undefined;

  const series = parsePriceSeries({
    id: isin,
    isin,
    currency,
    points,
  });

  return {
    ...series,
    source: "yahoo",
    delayed: true,
    fetchedAt: new Date().toISOString(),
    vendorSymbol: meta.symbol ?? symbol,
    quote: {
      last,
      previousClose,
      change,
      changePercent,
      currency,
      asOf,
    },
  };
}

export function createYahooMarketData(options: YahooMarketDataOptions = {}): MarketData {
  const fetchImpl = options.fetch ?? fetch;
  const range = options.range ?? "1y";
  const timeoutMs = options.timeoutMs ?? 8000;
  const userAgent = options.userAgent ?? DEFAULT_UA;
  const symbolForIsin = options.symbolForIsin ?? yahooSymbolForIsin;

  return {
    async getSeries(isin: string): Promise<MarketSeries> {
      const symbol = symbolForIsin(isin);
      if (!symbol) {
        throw new MarketDataError(`No Yahoo listing mapped for ISIN ${isin}`);
      }

      let lastError: unknown;
      for (const host of CHART_HOSTS) {
        const url = `${host}/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=${encodeURIComponent(range)}`;
        try {
          const body = await getJson(fetchImpl, url, { timeoutMs, userAgent });
          return parseYahooChart(isin.toUpperCase(), symbol, body);
        } catch (error) {
          lastError = error;
        }
      }
      throw new MarketDataError(
        `Yahoo chart fetch failed for ${symbol}`,
        lastError instanceof Error ? lastError : undefined,
      );
    },
  };
}

async function getJson(
  fetchImpl: typeof fetch,
  url: string,
  options: { timeoutMs: number; userAgent: string },
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);
  try {
    const response = await fetchImpl(url, {
      headers: {
        accept: "application/json",
        "user-agent": options.userAgent,
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new MarketDataError(`Yahoo HTTP ${response.status} for ${url}`);
    }
    return await response.json();
  } catch (error) {
    if (error instanceof MarketDataError) throw error;
    throw new MarketDataError(`Yahoo request failed for ${url}`, error);
  } finally {
    clearTimeout(timer);
  }
}

/** Daily bars: Yahoo unix seconds + exchange UTC offset → calendar date. */
export function barDate(unixSeconds: number, gmtOffset: number): string {
  return new Date((unixSeconds + gmtOffset) * 1000).toISOString().slice(0, 10);
}

/** LSE sometimes quotes in pence (GBp/GBX). v1 chart wants major units. */
export function normalizeQuotedPrice(
  currency: string,
  price: number,
): { currency: string; price: number } {
  if (currency === "GBp" || currency === "GBX") {
    return { currency: "GBP", price: price / 100 };
  }
  return { currency, price };
}

export function roundPrice(value: number, digits: number): number {
  const factor = 10 ** Math.min(Math.max(digits, 0), 6);
  return Math.round(value * factor) / factor;
}
