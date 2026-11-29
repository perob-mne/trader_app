import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createCatalog } from "./catalog.js";
import { JsonFileStore } from "../data/json-store.js";
import { NotFoundError } from "../data/store.js";
import { parseInstrument } from "../domain/instrument.js";
import type { PriceSeries } from "../domain/price-series.js";

const vwce = parseInstrument({
  id: "IE00BK5BQT80",
  isin: "IE00BK5BQT80",
  kind: "etf",
  name: "Vanguard FTSE All-World UCITS ETF USD Accumulating",
  ticker: "VWCE",
  currency: "USD",
  accumulating: true,
});

test("catalog lists ETFs and returns the matching price series", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "trader-catalog-"));
  const store = new JsonFileStore(dir);
  await store.collection("instruments").insert(vwce);
  await store.collection<PriceSeries>("prices").insert({
    id: vwce.isin,
    isin: vwce.isin,
    currency: "USD",
    points: [
      { date: "2026-11-26", close: 129.4 },
      { date: "2026-11-27", close: 130.82 },
    ],
  });

  const catalog = createCatalog(store);
  const listed = await catalog.listInstruments();
  assert.equal(listed.length, 1);
  assert.equal(listed[0]?.ticker, "VWCE");

  const series = await catalog.getPriceSeries(vwce.isin);
  assert.equal(series.points.length, 2);
  assert.equal(series.points.at(-1)?.close, 130.82);
});

test("catalog 404s when the ISIN has no instrument", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "trader-catalog-"));
  const catalog = createCatalog(new JsonFileStore(dir));
  await assert.rejects(catalog.getPriceSeries("IE00BK5BQT80"), NotFoundError);
});
