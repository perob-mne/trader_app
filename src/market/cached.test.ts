import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { JsonFileStore } from "../data/json-store.js";
import { NotFoundError } from "../data/store.js";
import { createCachedMarketData, createJsonMarketData } from "./cached.js";
import { MarketDataError, type MarketData, type MarketSeries } from "./port.js";

type PriceRecord = MarketSeries & { id: string };

const isin = "IE00BK5BQT80";

const sample: MarketSeries = {
  id: isin,
  isin,
  currency: "USD",
  points: [
    { date: "2026-11-26", close: 129.4 },
    { date: "2026-11-27", close: 130.82 },
  ],
  source: "sample",
  delayed: false,
};

const liveBar: MarketSeries = {
  id: isin,
  isin,
  currency: "EUR",
  points: [
    { date: "2026-11-27", close: 163.46 },
    { date: "2026-11-28", close: 165.46 },
  ],
  source: "yahoo",
  delayed: true,
  fetchedAt: "2026-11-28T16:00:00.000Z",
  vendorSymbol: "VWCE.DE",
  quote: {
    last: 165.46,
    previousClose: 163.46,
    change: 2,
    changePercent: 1.224,
    currency: "EUR",
    asOf: "2026-11-28T16:00:00.000Z",
  },
};

function fakeLive(impl: MarketData["getSeries"]): MarketData {
  return { getSeries: impl };
}

test("JSON-only market returns the sample series", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "trader-mkt-"));
  const store = new JsonFileStore(dir);
  await store.collection<PriceRecord>("prices").insert(sample);
  const market = createJsonMarketData(store);
  const series = await market.getSeries(isin);
  assert.equal(series.source, "sample");
  assert.equal(series.points.at(-1)?.close, 130.82);
});

test("cached adapter writes a live series into the JSON store", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "trader-mkt-"));
  const store = new JsonFileStore(dir);
  await store.collection<PriceRecord>("prices").insert(sample);
  let fetches = 0;
  const market = createCachedMarketData(
    store,
    fakeLive(async () => {
      fetches += 1;
      return liveBar;
    }),
    { ttlMs: 60_000, now: () => Date.parse("2026-11-28T16:01:00.000Z") },
  );

  const first = await market.getSeries(isin);
  assert.equal(first.source, "yahoo");
  assert.equal(first.currency, "EUR");
  const second = await market.getSeries(isin);
  assert.equal(fetches, 1, "memory TTL should skip a second Yahoo call");
  assert.equal(second.quote?.last, 165.46);

  const persisted = await store.collection<PriceRecord>("prices").getById(isin);
  assert.equal((persisted as MarketSeries | undefined)?.vendorSymbol, "VWCE.DE");
});

test("cached adapter falls back to sample JSON when Yahoo fails", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "trader-mkt-"));
  const store = new JsonFileStore(dir);
  await store.collection<PriceRecord>("prices").insert(sample);
  const market = createCachedMarketData(
    store,
    fakeLive(async () => {
      throw new MarketDataError("Yahoo HTTP 429");
    }),
  );
  const series = await market.getSeries(isin);
  assert.equal(series.source, "sample");
  assert.match(series.warning ?? "", /Live fetch failed/);
  assert.equal(series.points.at(-1)?.close, 130.82);
});

test("cached adapter errors when Yahoo fails and the store is empty", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "trader-mkt-"));
  const market = createCachedMarketData(
    new JsonFileStore(dir),
    fakeLive(async () => {
      throw new MarketDataError("timeout");
    }),
  );
  await assert.rejects(market.getSeries(isin), MarketDataError);
});

test("cached adapter serves a persisted Yahoo row without refetching inside TTL", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "trader-mkt-"));
  const store = new JsonFileStore(dir);
  await store.collection<PriceRecord>("prices").insert({ ...liveBar, source: "yahoo" });
  let fetches = 0;
  const market = createCachedMarketData(
    store,
    fakeLive(async () => {
      fetches += 1;
      throw new Error("should not fetch");
    }),
    { ttlMs: 60_000, now: () => Date.parse("2026-11-28T16:00:30.000Z") },
  );
  const series = await market.getSeries(isin);
  assert.equal(series.source, "json-cache");
  assert.equal(series.delayed, true);
  assert.equal(fetches, 0);
});

test("JSON-only market 404s when the ISIN has no prices", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "trader-mkt-"));
  const market = createJsonMarketData(new JsonFileStore(dir));
  await assert.rejects(market.getSeries(isin), NotFoundError);
});
