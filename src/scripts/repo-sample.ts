import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadSampleData } from "../app/load-sample.js";
import { JsonFileStore } from "../data/json-store.js";

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export async function loadRepoSample(root = defaultRoot) {
  const store = new JsonFileStore(path.join(root, "data/db"));
  return loadSampleData(store, path.join(root, "data/sample"));
}
