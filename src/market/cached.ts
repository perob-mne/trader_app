/**
 * JSON collection as cache + fallback in front of a live MarketData adapter.
 * Fresh Yahoo bars are upserted into `prices`; on vendor failure the last
 * cached series (or the sample seed) is returned instead of failing the chart.
 */

import { NotFoundError, type Store } from "../data/store.js";
import { parsePriceSeries } from "../domain/price-series.js";
import {
  MarketDataError,
  type MarketData,
  type MarketQuote,
  type MarketSeries,
  type MarketSource,
} from "./port.js";

export const DEFAULT_CACHE_TTL_MS = 15 * 60 * 1000;

export interface CachedMarketData extends MarketData {
  warm(isins: string[]): Promise<void>;
}

export interface CachedMarketDataOptions {
  ttlMs?: number;
  now?: () => number;
  /** Delay between warm() fetches so we do not burst the unofficial API. */
  warmGapMs?: number;
}

type CacheRecord = MarketSeries & { id: string };

export function createJsonMarketData(store: Store): CachedMarketData {
  const prices = store.collection<CacheRecord>("prices");
  return {
    async getSeries(isin: string): Promise<MarketSeries> {
      const row = await prices.getById(isin);
      if (row === undefined) {
        throw new NotFoundError("prices", isin);
      }
      return snapshotFromRecord(row, "sample");
    },
    async warm(): Promise<void> {
      // JSON-only: nothing to prefetch.
    },
  };
}

export function createCachedMarketData(
  store: Store,
  live: MarketData,
  options: CachedMarketDataOptions = {},
): CachedMarketData {
  const prices = store.collection<CacheRecord>("prices");
  const ttlMs = options.ttlMs ?? DEFAULT_CACHE_TTL_MS;
  const now = options.now ?? Date.now;
  const warmGapMs = options.warmGapMs ?? 150;
  const memory = new Map<string, { series: MarketSeries; storedAt: number }>();

  async function readStore(isin: string): Promise<MarketSeries | undefined> {
    const row = await prices.getById(isin);
    return row === undefined ? undefined : snapshotFromRecord(row, inferSource(row));
  }

  function memoryHit(isin: string): MarketSeries | undefined {
    const cached = memory.get(isin);
    if (!cached) return undefined;
    if (now() - cached.storedAt > ttlMs) return undefined;
    return cached.series;
  }

  function remember(series: MarketSeries): MarketSeries {
    memory.set(series.isin, { series, storedAt: now() });
    return series;
  }

  return {
    async getSeries(isin: string): Promise<MarketSeries> {
      const key = isin.toUpperCase();
      const freshMemory = memoryHit(key);
      if (freshMemory) return freshMemory;

      const stored = await readStore(key);
      if (stored && isFreshYahoo(stored, ttlMs, now())) {
        return remember(stored);
      }

      try {
        const liveSeries = await live.getSeries(key);
        const record: CacheRecord = { ...liveSeries, id: key };
        await prices.upsert(record);
        return remember(liveSeries);
      } catch (error) {
        if (stored) {
          return remember({
            ...stored,
            warning: fallbackWarning(error, stored.source),
          });
        }
        if (error instanceof NotFoundError) throw error;
        throw new MarketDataError(
          `No live price and no JSON fallback for ${key}`,
          error,
        );
      }
    },

    async warm(isins: string[]): Promise<void> {
      for (const [index, isin] of isins.entries()) {
        if (index > 0 && warmGapMs > 0) {
          await delay(warmGapMs);
        }
        try {
          await this.getSeries(isin);
        } catch {
          // Warm is best-effort; the chart path still falls back per ISIN.
        }
      }
    },
  };
}


function inferSource(row: CacheRecord): MarketSource {
  if (row.source === "yahoo" || row.source === "json-cache" || row.source === "sample") {
    return row.source === "yahoo" ? "json-cache" : row.source;
  }
  if (typeof row.fetchedAt === "string") return "json-cache";
  return "sample";
}

function isFreshYahoo(series: MarketSeries, ttlMs: number, nowMs: number): boolean {
  if (series.source !== "yahoo" && series.source !== "json-cache") return false;
  if (!series.fetchedAt) return false;
  const fetched = Date.parse(series.fetchedAt);
  if (Number.isNaN(fetched)) return false;
  return nowMs - fetched <= ttlMs;
}

function snapshotFromRecord(row: CacheRecord, source: MarketSource): MarketSeries {
  const series = parsePriceSeries(row);
  const quote = asQuote(row.quote, series.currency, series.points.at(-1)?.close);
  return {
    ...series,
    source,
    delayed: source !== "sample",
    fetchedAt: typeof row.fetchedAt === "string" ? row.fetchedAt : undefined,
    vendorSymbol: typeof row.vendorSymbol === "string" ? row.vendorSymbol : undefined,
    quote,
    warning: typeof row.warning === "string" ? row.warning : undefined,
  };
}

function asQuote(value: MarketQuote | undefined, currency: string, lastClose?: number): MarketQuote | undefined {
  if (value && typeof value.last === "number") {
    return {
      last: value.last,
      previousClose: value.previousClose,
      change: value.change,
      changePercent: value.changePercent,
      currency: value.currency || currency,
      asOf: value.asOf,
    };
  }
  if (typeof lastClose === "number") {
    return { last: lastClose, currency };
  }
  return undefined;
}

function fallbackWarning(error: unknown, source: MarketSource): string {
  const reason = error instanceof Error ? error.message : String(error);
  const origin = source === "sample" ? "sample JSON" : "cached Yahoo JSON";
  return `Live fetch failed (${reason}). Showing ${origin} fallback.`;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
