import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JsonFileStore } from "../data/json-store.js";
import { parseInstrument, type EtfInstrument } from "../domain/instrument.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const samplePath = path.join(repoRoot, "data/sample/instruments.json");
const dbDir = path.join(repoRoot, "data/db");

const parsed: unknown = JSON.parse(await readFile(samplePath, "utf8"));
if (parsed === null || typeof parsed !== "object" || !("records" in parsed)) {
  throw new Error(`${samplePath} must be an envelope with a records array`);
}
const records = (parsed as { records: unknown }).records;
if (!Array.isArray(records)) {
  throw new Error(`${samplePath} records must be an array`);
}

const instruments = records.map((record, index) => {
  try {
    return parseInstrument(record);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Sample record ${index}: ${reason}`);
  }
});

const store = new JsonFileStore(dbDir);
const collection = store.collection<EtfInstrument>("instruments");

for (const instrument of instruments) {
  await collection.upsert(instrument);
}

const loaded = await collection.list();
console.log(`Loaded ${loaded.length} instruments into ${path.join(dbDir, "instruments.json")}`);
const tickerWidth = Math.max(...loaded.map((row) => row.ticker.length), 6);
for (const row of loaded) {
  const ter = row.terBps === undefined ? "" : `${(row.terBps / 100).toFixed(2)}% TER`;
  console.log(
    `  ${row.isin}  ${row.ticker.padEnd(tickerWidth)}  ${row.name}${ter ? `  (${ter})` : ""}`,
  );
}
