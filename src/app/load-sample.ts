import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseInstrument, type EtfInstrument } from "../domain/instrument.js";
import { parsePriceSeries, type PriceSeries } from "../domain/price-series.js";
import type { Store } from "../data/store.js";

type Envelope = { records: unknown };

async function readEnvelope(file: string): Promise<unknown[]> {
  const parsed: unknown = JSON.parse(await readFile(file, "utf8"));
  if (parsed === null || typeof parsed !== "object" || !("records" in parsed)) {
    throw new Error(`${file} must be an envelope with a records array`);
  }
  const records = (parsed as Envelope).records;
  if (!Array.isArray(records)) {
    throw new Error(`${file} records must be an array`);
  }
  return records;
}

export interface LoadSampleResult {
  instruments: EtfInstrument[];
  prices: PriceSeries[];
}

/** Upserts committed seed files into the live JSON store. */
export async function loadSampleData(store: Store, sampleDir: string): Promise<LoadSampleResult> {
  const instrumentRecords = await readEnvelope(path.join(sampleDir, "instruments.json"));
  const priceRecords = await readEnvelope(path.join(sampleDir, "prices.json"));

  const instruments = instrumentRecords.map((record, index) => {
    try {
      return parseInstrument(record);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`Sample instrument ${index}: ${reason}`);
    }
  });
  const prices = priceRecords.map((record, index) => {
    try {
      return parsePriceSeries(record);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`Sample price series ${index}: ${reason}`);
    }
  });

  const instrumentCollection = store.collection<EtfInstrument>("instruments");
  const priceCollection = store.collection<PriceSeries>("prices");

  for (const instrument of instruments) {
    await instrumentCollection.upsert(instrument);
  }
  for (const series of prices) {
    await priceCollection.upsert(series);
  }

  return {
    instruments: await instrumentCollection.list(),
    prices: await priceCollection.list(),
  };
}
