import http from "node:http";
import { createCatalog, type Catalog } from "../app/catalog.js";
import { NotFoundError, type Store } from "../data/store.js";
import { PriceSeriesParseError } from "../domain/price-series.js";
import { InstrumentParseError } from "../domain/instrument.js";
import { MarketDataError, type MarketData } from "../market/port.js";

const PRICES_PATH = /^\/api\/instruments\/([^/]+)\/prices$/;

export interface ApiServerOptions {
  host?: string;
  port: number;
  market?: MarketData;
}

export function createApiServer(store: Store, market?: MarketData): http.Server {
  const catalog = createCatalog(store, market);
  return http.createServer((req, res) => {
    void handle(req, res, catalog);
  });
}

export function listenApi(
  store: Store,
  options: ApiServerOptions,
): Promise<{ url: string; close: () => Promise<void> }> {
  const host = options.host ?? "127.0.0.1";
  const server = createApiServer(store, options.market);
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port, host, () => {
      const address = server.address();
      if (address === null || typeof address === "string") {
        reject(new Error("API server has no TCP address"));
        return;
      }
      resolve({
        url: `http://${host}:${address.port}`,
        close: () =>
          new Promise((closeResolve, closeReject) => {
            server.close((error) => (error ? closeReject(error) : closeResolve()));
          }),
      });
    });
  });
}

async function handle(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  catalog: Catalog,
): Promise<void> {
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (req.method === "GET" && url.pathname === "/api/health") {
      json(res, 200, { ok: true });
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/instruments") {
      json(res, 200, { records: await catalog.listInstruments() });
      return;
    }
    const pricesMatch = url.pathname.match(PRICES_PATH);
    if (req.method === "GET" && pricesMatch) {
      const isin = decodeURIComponent(pricesMatch[1] ?? "");
      json(res, 200, await catalog.getPriceSeries(isin));
      return;
    }
    json(res, 404, { error: "not_found", message: "Unknown route" });
  } catch (error) {
    if (error instanceof NotFoundError) {
      json(res, 404, { error: "not_found", message: error.message });
      return;
    }
    if (error instanceof InstrumentParseError || error instanceof PriceSeriesParseError) {
      json(res, 400, { error: "bad_request", message: error.message });
      return;
    }
    if (error instanceof MarketDataError) {
      json(res, 502, { error: "market_data", message: error.message });
      return;
    }
    json(res, 500, { error: "internal", message: "Unexpected error" });
  }
}

function json(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status);
  res.end(`${JSON.stringify(body)}\n`);
}
