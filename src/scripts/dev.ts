import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer as createViteServer } from "vite";
import { listenApi } from "../api/server.js";
import { JsonFileStore } from "../data/json-store.js";
import { loadRepoSample } from "./repo-sample.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const apiPort = Number(process.env.API_PORT ?? 8787);
const uiPort = Number(process.env.UI_PORT ?? 5173);

const { instruments, prices } = await loadRepoSample(repoRoot);
const store = new JsonFileStore(path.join(repoRoot, "data/db"));
const api = await listenApi(store, { port: apiPort });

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

console.log(
  `Sample store: ${instruments.length} ETFs, ${prices.length} price series`,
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
