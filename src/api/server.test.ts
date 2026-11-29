import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { listenApi } from "./server.js";
import { JsonFileStore } from "../data/json-store.js";
import { parseInstrument } from "../domain/instrument.js";
import type { PriceSeries } from "../domain/price-series.js";

test("API lists instruments and returns one ISIN price series", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "trader-api-"));
  const store = new JsonFileStore(dir);
  const vwce = parseInstrument({
    id: "IE00BK5BQT80",
    isin: "IE00BK5BQT80",
    kind: "etf",
    name: "Vanguard FTSE All-World UCITS ETF USD Accumulating",
    ticker: "VWCE",
    currency: "USD",
    accumulating: true,
  });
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

  const api = await listenApi(store, { port: 0 });
  try {
    const listed = await fetch(`${api.url}/api/instruments`);
    assert.equal(listed.status, 200);
    const body = (await listed.json()) as { records: Array<{ ticker: string }> };
    assert.equal(body.records[0]?.ticker, "VWCE");

    const prices = await fetch(`${api.url}/api/instruments/${vwce.isin}/prices`);
    assert.equal(prices.status, 200);
    const series = (await prices.json()) as { points: Array<{ close: number }> };
    assert.equal(series.points.at(-1)?.close, 130.82);

    const missing = await fetch(`${api.url}/api/instruments/IE00B4L5Y983/prices`);
    assert.equal(missing.status, 404);
  } finally {
    await api.close();
  }
});
