import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer as createViteServer } from "vite";
import { listenApi } from "../api/server.js";
import { JsonFileStore } from "../data/json-store.js";
import { createLiveMarketData } from "../market/live.js";
import { loadRepoSample } from "./repo-sample.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const apiPort = Number(process.env.API_PORT ?? 8787);
const uiPort = Number(process.env.UI_PORT ?? 5173);

const { instruments, prices } = await loadRepoSample(repoRoot);
const store = new JsonFileStore(path.join(repoRoot, "data/db"));
const market = createLiveMarketData(store);
const api = await listenApi(store, { port: apiPort, market });
await market.warm(instruments.map((row) => row.isin));

const vite = await createViteServer({
  configFile: path.join(repoRoot, "vite.config.ts"),
  server: {
    host: "127.0.0.1",
    port: uiPort,
    strictPort: true,
    proxy: {
      "/api": api.url,
    },
  },
});
await vite.listen();

const mode = (process.env.MARKET_DATA ?? "yahoo").toLowerCase() === "json" ? "json" : "yahoo";
console.log(
  `Store: ${instruments.length} ETFs, ${prices.length} seeded series; market=${mode} (JSON cache/fallback)`,
);
console.log(`API  ${api.url}`);
vite.printUrls();
console.log("Open the UI URL, pick an ETF, and the line chart should update.");

async function shutdown(): Promise<void> {
  await vite.close();
  await api.close();
  process.exit(0);
}

process.on("SIGINT", () => {
  void shutdown();
});
process.on("SIGTERM", () => {
  void shutdown();
});
