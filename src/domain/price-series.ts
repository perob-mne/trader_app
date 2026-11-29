/**
 * Sample close series for one ISIN. v1 stores synthetic points in the JSON
 * `prices` collection so the chart UI has something to draw. This is not a
 * market-data vendor feed — that arrives later behind a MarketData port.
 */

import { isValidIsin } from "./instrument.js";

const DATE_FORMAT = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY_FORMAT = /^[A-Z]{3}$/;

export interface PricePoint {
  /** Calendar date of the close, UTC, `YYYY-MM-DD`. */
  date: string;
  close: number;
}

export interface PriceSeries {
  /** v1: same as ISIN, matching the instrument id. */
  id: string;
  isin: string;
  currency: string;
  points: PricePoint[];
}

export class PriceSeriesParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PriceSeriesParseError";
  }
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new PriceSeriesParseError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function parsePoint(value: unknown, index: number): PricePoint {
  if (value === null || typeof value !== "object") {
    throw new PriceSeriesParseError(`points[${index}] must be an object`);
  }
  const raw = value as Record<string, unknown>;
  const date = requireString(raw.date, `points[${index}].date`);
  if (!DATE_FORMAT.test(date)) {
    throw new PriceSeriesParseError(`points[${index}].date must be YYYY-MM-DD, got "${date}"`);
  }
  if (Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
    throw new PriceSeriesParseError(`points[${index}].date is not a real calendar day: "${date}"`);
  }
  if (typeof raw.close !== "number" || !Number.isFinite(raw.close) || raw.close <= 0) {
    throw new PriceSeriesParseError(`points[${index}].close must be a finite number > 0`);
  }
  return { date, close: raw.close };
}

/**
 * Parses one ISIN's close series. Rejects empty series and duplicate dates so
 * the chart always has a well-ordered line.
 */
export function parsePriceSeries(input: unknown): PriceSeries {
  if (input === null || typeof input !== "object") {
    throw new PriceSeriesParseError("price series must be an object");
  }
  const raw = input as Record<string, unknown>;
  const isin = requireString(raw.isin, "isin").toUpperCase();
  if (!isValidIsin(isin)) {
    throw new PriceSeriesParseError(`invalid ISIN "${isin}"`);
  }
  const id = requireString(raw.id, "id");
  if (id !== isin) {
    throw new PriceSeriesParseError(`v1 price series id must equal ISIN (got id="${id}", isin="${isin}")`);
  }
  const currency = requireString(raw.currency, "currency").toUpperCase();
  if (!CURRENCY_FORMAT.test(currency)) {
    throw new PriceSeriesParseError(`currency must be ISO 4217, got "${currency}"`);
  }
  if (!Array.isArray(raw.points) || raw.points.length === 0) {
    throw new PriceSeriesParseError("points must be a non-empty array");
  }

  const points = raw.points.map(parsePoint);
  const seen = new Set<string>();
  for (const point of points) {
    if (seen.has(point.date)) {
      throw new PriceSeriesParseError(`duplicate point date "${point.date}"`);
    }
    seen.add(point.date);
  }
  points.sort((a, b) => a.date.localeCompare(b.date));

  return { id: isin, isin, currency, points };
}
