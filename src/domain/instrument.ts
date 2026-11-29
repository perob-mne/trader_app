/**
 * Instrument is the security (identified by ISIN), not a venue listing.
 * v1 persists only `kind: "etf"`. Other kinds are reserved on the union so
 * later versions can add equities, bonds, etc. without renaming this type.
 */

export const INSTRUMENT_KINDS = ["etf", "equity", "bond"] as const;
export type InstrumentKind = (typeof INSTRUMENT_KINDS)[number];

export const V1_INSTRUMENT_KINDS = ["etf"] as const;
export type V1InstrumentKind = (typeof V1_INSTRUMENT_KINDS)[number];

export interface InstrumentBase {
  /** v1: same as ISIN. Later Postgres rows may use a UUID with a unique ISIN. */
  id: string;
  isin: string;
  kind: InstrumentKind;
  name: string;
  /**
   * Convenience short code (often Xetra/LSE). Not unique and not identity.
   * Listings/venues are a later module.
   */
  ticker: string;
  /** Fund/security currency (ISO 4217), not the quote currency of a listing. */
  currency: string;
}

export interface EtfInstrument extends InstrumentBase {
  kind: "etf";
  accumulating: boolean;
  /** Total expense ratio in basis points (22 = 0.22%). Illustrative in sample data. */
  terBps?: number;
  indexName?: string;
}

/** Kinds that exist on the type union but are not accepted in v1 data. */
export interface EquityInstrument extends InstrumentBase {
  kind: "equity";
}

export interface BondInstrument extends InstrumentBase {
  kind: "bond";
}

export type Instrument = EtfInstrument | EquityInstrument | BondInstrument;

const ISIN_FORMAT = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
const CURRENCY_FORMAT = /^[A-Z]{3}$/;

/** ISO 6166: letters A–Z map to 10–35, then Luhn over the resulting digits. */
export function isinCheckDigit(body11: string): number {
  if (!/^[A-Z]{2}[A-Z0-9]{9}$/.test(body11)) {
    throw new RangeError(`ISIN body must be 11 A–Z/0–9 chars, got "${body11}"`);
  }
  let digits = "";
  for (const char of body11) {
    digits += /[A-Z]/.test(char) ? String(char.charCodeAt(0) - 55) : char;
  }
  let sum = 0;
  let doubleIt = true;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    const digit = digits[i];
    if (digit === undefined) continue;
    let n = Number(digit);
    if (doubleIt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    doubleIt = !doubleIt;
  }
  return (10 - (sum % 10)) % 10;
}

export function isValidIsin(isin: string): boolean {
  if (!ISIN_FORMAT.test(isin)) return false;
  return isinCheckDigit(isin.slice(0, 11)) === Number(isin[11]);
}

export class InstrumentParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InstrumentParseError";
  }
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new InstrumentParseError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function requireBoolean(value: unknown, field: string): boolean {
  if (typeof value !== "boolean") {
    throw new InstrumentParseError(`${field} must be a boolean`);
  }
  return value;
}

/**
 * Parses and validates a v1 instrument. Rejects reserved kinds so sample data
 * cannot silently grow past the first-release scope.
 */
export function parseInstrument(input: unknown): EtfInstrument {
  if (input === null || typeof input !== "object") {
    throw new InstrumentParseError("instrument must be an object");
  }
  const raw = input as Record<string, unknown>;
  const kind = requireString(raw.kind, "kind");
  if (kind !== "etf") {
    throw new InstrumentParseError(
      `v1 only accepts kind "etf" (reserved later: equity, bond); got "${kind}"`,
    );
  }
  const isin = requireString(raw.isin, "isin").toUpperCase();
  if (!isValidIsin(isin)) {
    throw new InstrumentParseError(`invalid ISIN "${isin}"`);
  }
  const id = requireString(raw.id, "id");
  if (id !== isin) {
    throw new InstrumentParseError(`v1 instrument id must equal ISIN (got id="${id}", isin="${isin}")`);
  }
  const currency = requireString(raw.currency, "currency").toUpperCase();
  if (!CURRENCY_FORMAT.test(currency)) {
    throw new InstrumentParseError(`currency must be ISO 4217, got "${currency}"`);
  }

  const instrument: EtfInstrument = {
    id: isin,
    isin,
    kind: "etf",
    name: requireString(raw.name, "name"),
    ticker: requireString(raw.ticker, "ticker").toUpperCase(),
    currency,
    accumulating: requireBoolean(raw.accumulating, "accumulating"),
  };

  if (raw.terBps !== undefined) {
    if (typeof raw.terBps !== "number" || !Number.isInteger(raw.terBps) || raw.terBps < 0) {
      throw new InstrumentParseError("terBps must be a non-negative integer");
    }
    instrument.terBps = raw.terBps;
  }
  if (raw.indexName !== undefined) {
    instrument.indexName = requireString(raw.indexName, "indexName");
  }
  return instrument;
}
