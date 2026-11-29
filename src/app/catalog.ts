/**
 * Read-side use cases for the chart window: list v1 ETFs and fetch the sample
 * close series for one ISIN. Talks to the Store port only.
 */

import { parseInstrument, type EtfInstrument } from "../domain/instrument.js";
import { parsePriceSeries, type PriceSeries } from "../domain/price-series.js";
import { NotFoundError, type Store } from "../data/store.js";

export interface Catalog {
  listInstruments(): Promise<EtfInstrument[]>;
  getPriceSeries(isin: string): Promise<PriceSeries>;
}

export function createCatalog(store: Store): Catalog {
  const instruments = store.collection("instruments");
  const prices = store.collection("prices");

  return {
    async listInstruments(): Promise<EtfInstrument[]> {
      const rows = await instruments.list();
      return rows
        .map((row) => parseInstrument(row))
        .sort((a, b) => a.ticker.localeCompare(b.ticker));
    },

    async getPriceSeries(isin: string): Promise<PriceSeries> {
      const instrument = await instruments.getById(isin);
      if (instrument === undefined) {
        throw new NotFoundError("instruments", isin);
      }
      parseInstrument(instrument);
      const series = await prices.getById(isin);
      if (series === undefined) {
        throw new NotFoundError("prices", isin);
      }
      return parsePriceSeries(series);
    },
  };
}
