import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { parseInstrument } from "./instrument.js";
import { parsePriceSeries } from "./price-series.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

test("parsePriceSeries accepts a sorted unique close series", () => {
  const series = parsePriceSeries({
    id: "IE00BK5BQT80",
    isin: "ie00bk5bqt80",
    currency: "usd",
    points: [
      { date: "2026-11-27", close: 130.82 },
      { date: "2026-11-26", close: 129.4 },
    ],
  });
  assert.equal(series.isin, "IE00BK5BQT80");
  assert.equal(series.currency, "USD");
  assert.deepEqual(
    series.points.map((point) => point.date),
    ["2026-11-26", "2026-11-27"],
  );
});

test("parsePriceSeries rejects reserved-shape mistakes", () => {
  assert.throws(
    () =>
      parsePriceSeries({
        id: "IE00BK5BQT80",
        isin: "IE00BK5BQT80",
        currency: "USD",
        points: [],
      }),
    /non-empty array/,
  );
  assert.throws(
    () =>
      parsePriceSeries({
        id: "IE00BK5BQT80",
        isin: "IE00BK5BQT80",
        currency: "USD",
        points: [
          { date: "2026-11-26", close: 1 },
          { date: "2026-11-26", close: 2 },
        ],
      }),
    /duplicate point date/,
  );
});

test("sample prices cover every sample instrument", async () => {
  const instrumentsRaw = JSON.parse(
    await readFile(path.join(repoRoot, "data/sample/instruments.json"), "utf8"),
  ) as { records: unknown[] };
  const pricesRaw = JSON.parse(
    await readFile(path.join(repoRoot, "data/sample/prices.json"), "utf8"),
  ) as { records: unknown[] };

  const instruments = instrumentsRaw.records.map(parseInstrument);
  const series = pricesRaw.records.map(parsePriceSeries);
  const isins = new Set(instruments.map((row) => row.isin));
  assert.equal(series.length, instruments.length);
  for (const row of series) {
    assert.equal(isins.has(row.isin), true, row.isin);
    assert.ok(row.points.length >= 2, row.isin);
  }
});
