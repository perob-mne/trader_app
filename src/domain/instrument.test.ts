import assert from "node:assert/strict";
import { test } from "node:test";
import { isValidIsin, parseInstrument } from "./instrument.js";

const sampleIsins = [
  "IE00BK5BQT80",
  "IE00B4L5Y983",
  "IE00B5BMR087",
  "IE00BFMXXD54",
  "IE00BKM4GZ66",
];

test("sample ISINs pass ISO 6166 check digits", () => {
  for (const isin of sampleIsins) {
    assert.equal(isValidIsin(isin), true, isin);
  }
});

test("rejects a well-formed ISIN with a bad check digit", () => {
  assert.equal(isValidIsin("IE00BK5BQT81"), false);
});

test("parseInstrument accepts a v1 ETF and normalizes case", () => {
  const instrument = parseInstrument({
    id: "IE00BK5BQT80",
    isin: "IE00BK5BQT80",
    kind: "etf",
    name: "Vanguard FTSE All-World UCITS ETF USD Accumulating",
    ticker: "vwce",
    currency: "usd",
    accumulating: true,
    terBps: 22,
    indexName: "FTSE All-World",
  });
  assert.equal(instrument.ticker, "VWCE");
  assert.equal(instrument.currency, "USD");
  assert.equal(instrument.kind, "etf");
});

test("parseInstrument rejects reserved kinds in v1", () => {
  assert.throws(
    () =>
      parseInstrument({
        id: "US0378331005",
        isin: "US0378331005",
        kind: "equity",
        name: "Apple Inc.",
        ticker: "AAPL",
        currency: "USD",
      }),
    /v1 only accepts kind "etf"/,
  );
});
