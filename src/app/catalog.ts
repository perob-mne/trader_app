/**
 * Read-side use cases for the chart window: list v1 ETFs and fetch one
 * ISIN's close series. Instruments stay on the Store port; prices come
 * from the MarketData port when wired (Yahoo + JSON cache), otherwise
 * from the `prices` collection.
 */

import { parseInstrument, type EtfInstrument } from "../domain/instrument.js";
import { parsePriceSeries } from "../domain/price-series.js";
import { NotFoundError, type Store } from "../data/store.js";
import type { MarketData, MarketSeries } from "../market/port.js";

export interface Catalog {
  listInstruments(): Promise<EtfInstrument[]>;
  getPriceSeries(isin: string): Promise<MarketSeries>;
}

export function createCatalog(store: Store, market?: MarketData): Catalog {
  const instruments = store.collection("instruments");
  const prices = store.collection("prices");

  return {
    async listInstruments(): Promise<EtfInstrument[]> {
      const rows = await instruments.list();
      return rows
        .map((row) => parseInstrument(row))
        .sort((a, b) => a.ticker.localeCompare(b.ticker));
    },

    async getPriceSeries(isin: string): Promise<MarketSeries> {
      const instrument = await instruments.getById(isin);
      if (instrument === undefined) {
        throw new NotFoundError("instruments", isin);
      }
      parseInstrument(instrument);
      if (market) {
        return market.getSeries(isin);
      }
      const series = await prices.getById(isin);
      if (series === undefined) {
        throw new NotFoundError("prices", isin);
      }
      return {
        ...parsePriceSeries(series),
        source: "sample",
        delayed: false,
      };
    },
  };
}
