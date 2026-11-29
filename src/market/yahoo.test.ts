import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { MarketDataError } from "./port.js";
import { createYahooMarketData, normalizeQuotedPrice, parseYahooChart } from "./yahoo.js";

const fixtureDir = path.dirname(fileURLToPath(import.meta.url));

test("parseYahooChart maps VWCE.DE daily bars onto the ISIN and skips null closes", async () => {
  const body = JSON.parse(
    await readFile(path.join(fixtureDir, "fixtures/yahoo-chart-vwce.json"), "utf8"),
  ) as unknown;
  const series = parseYahooChart("IE00BK5BQT80", "VWCE.DE", body);
  assert.equal(series.isin, "IE00BK5BQT80");
  assert.equal(series.currency, "EUR");
  assert.equal(series.source, "yahoo");
  assert.equal(series.delayed, true);
  assert.equal(series.vendorSymbol, "VWCE.DE");
  assert.deepEqual(
    series.points.map((point) => point.close),
    [163, 163.46, 165.46],
  );
  assert.equal(series.quote?.last, 165.46);
  assert.equal(series.quote?.previousClose, 163.46);
  assert.equal(series.quote?.change, 2);
  assert.equal(series.quote?.changePercent, 1.224);
});

test("parseYahooChart uses daily percent, not chartPreviousClose from the range start", () => {
  const series = parseYahooChart("IE00B5BMR087", "CSPX.L", {
    chart: {
      result: [
        {
          meta: {
            currency: "USD",
            symbol: "CSPX.L",
            instrumentType: "ETF",
            regularMarketPrice: 786.42,
            regularMarketChangePercent: 0.657,
            chartPreviousClose: 729.54,
            regularMarketTime: 1732809600,
            gmtoffset: 0,
            priceHint: 2,
          },
          timestamp: [1600000000, 1732665600, 1732752000],
          indicators: { quote: [{ close: [729.54, 781.29, 786.42] }] },
        },
      ],
    },
  });
  assert.equal(series.quote?.last, 786.42);
  assert.equal(series.quote?.previousClose, 781.29);
  assert.equal(series.quote?.change, 5.13);
  assert.equal(series.quote?.changePercent, 0.657);
});

test("parseYahooChart rejects a non-ETF Yahoo instrument", () => {
  assert.throws(
    () =>
      parseYahooChart("IE00BK5BQT80", "AAPL", {
        chart: {
          result: [
            {
              meta: { currency: "USD", instrumentType: "EQUITY", regularMarketPrice: 1 },
              timestamp: [1],
              indicators: { quote: [{ close: [1] }] },
            },
          ],
        },
      }),
    /not an ETF/,
  );
});

test("createYahooMarketData uses the ISIN map and retries the second host", async () => {
  const calls: string[] = [];
  const fixture = JSON.parse(
    await readFile(path.join(fixtureDir, "fixtures/yahoo-chart-vwce.json"), "utf8"),
  ) as unknown;
  const market = createYahooMarketData({
    timeoutMs: 200,
    fetch: async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("query1.finance.yahoo.com")) {
        return new Response("nope", { status: 429 });
      }
      return new Response(JSON.stringify(fixture), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  });
  const series = await market.getSeries("IE00BK5BQT80");
  assert.equal(series.vendorSymbol, "VWCE.DE");
  assert.equal(calls.length, 2);
  assert.match(calls[0] ?? "", /query1\.finance\.yahoo\.com\/v8\/finance\/chart\/VWCE\.DE/);
  assert.match(calls[1] ?? "", /query2\.finance\.yahoo\.com/);
});

test("createYahooMarketData fails closed for unmapped ISINs without fetching", async () => {
  let fetched = false;
  const market = createYahooMarketData({
    fetch: async () => {
      fetched = true;
      return new Response("{}", { status: 200 });
    },
  });
  await assert.rejects(market.getSeries("US0378331005"), MarketDataError);
  assert.equal(fetched, false);
});

test("normalizeQuotedPrice converts LSE pence to GBP", () => {
  assert.deepEqual(normalizeQuotedPrice("GBp", 7864), { currency: "GBP", price: 78.64 });
  assert.deepEqual(normalizeQuotedPrice("EUR", 165.46), { currency: "EUR", price: 165.46 });
});
