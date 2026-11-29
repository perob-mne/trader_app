import { loadRepoSample } from "./repo-sample.js";

const { instruments, prices } = await loadRepoSample();
console.log(`Loaded ${instruments.length} instruments and ${prices.length} price series into data/db/`);
const tickerWidth = Math.max(...instruments.map((row) => row.ticker.length), 6);
for (const row of instruments) {
  const series = prices.find((item) => item.isin === row.isin);
  const last = series?.points.at(-1);
  const lastLabel = last ? `  last sample close ${last.close.toFixed(2)} ${row.currency}` : "";
  console.log(`  ${row.isin}  ${row.ticker.padEnd(tickerWidth)}  ${row.name}${lastLabel}`);
}
