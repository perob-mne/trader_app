import type { Store } from "../data/store.js";
import { createCachedMarketData, createJsonMarketData, DEFAULT_CACHE_TTL_MS, type CachedMarketData } from "./cached.js";
import { createYahooMarketData } from "./yahoo.js";

/** Compose the default v1.2 adapter: Yahoo unofficial, JSON cache, sample fallback. */
export function createLiveMarketData(
  store: Store,
  env: NodeJS.ProcessEnv = process.env,
): CachedMarketData {
  if ((env.MARKET_DATA ?? "yahoo").toLowerCase() === "json") {
    return createJsonMarketData(store);
  }
  const ttlRaw = env.MARKET_CACHE_TTL_MS;
  const parsedTtl = ttlRaw ? Number(ttlRaw) : DEFAULT_CACHE_TTL_MS;
  const ttlMs = Number.isFinite(parsedTtl) && parsedTtl > 0 ? parsedTtl : DEFAULT_CACHE_TTL_MS;
  return createCachedMarketData(
    store,
    createYahooMarketData({ range: env.YAHOO_RANGE ?? "1y" }),
    { ttlMs },
  );
}
