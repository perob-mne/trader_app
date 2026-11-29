export interface Instrument {
  id: string;
  isin: string;
  kind: "etf";
  name: string;
  ticker: string;
  currency: string;
  accumulating: boolean;
  terBps?: number;
  indexName?: string;
}

export interface PricePoint {
  date: string;
  close: number;
}

export interface PriceSeries {
  id: string;
  isin: string;
  currency: string;
  points: PricePoint[];
}

async function request<T>(path: string): Promise<T> {
  const response = await fetch(path);
  if (!response.ok) {
    let detail = response.statusText;
    try {
      const body = (await response.json()) as { message?: string };
      if (body.message) detail = body.message;
    } catch {
      // keep statusText
    }
    throw new Error(detail);
  }
  return (await response.json()) as T;
}

export function listInstruments(): Promise<{ records: Instrument[] }> {
  return request("/api/instruments");
}

export function getPriceSeries(isin: string): Promise<PriceSeries> {
  return request(`/api/instruments/${encodeURIComponent(isin)}/prices`);
}
