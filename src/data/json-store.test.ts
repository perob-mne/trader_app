import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { DuplicateIdError, NotFoundError } from "./store.js";
import { JsonFileStore } from "./json-store.js";

type Row = { id: string; name: string };

test("JsonFileStore supports collection CRUD and persists JSON", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "trader-store-"));
  const store = new JsonFileStore(dir);
  const items = store.collection<Row>("items");

  assert.deepEqual(await items.list(), []);

  await items.insert({ id: "b", name: "beta" });
  await items.insert({ id: "a", name: "alpha" });
  assert.deepEqual(await items.list(), [
    { id: "a", name: "alpha" },
    { id: "b", name: "beta" },
  ]);

  await assert.rejects(items.insert({ id: "a", name: "again" }), DuplicateIdError);

  const updated = await items.update("b", { name: "beta2" });
  assert.deepEqual(updated, { id: "b", name: "beta2" });
  assert.equal((await items.getById("b"))?.name, "beta2");

  await items.upsert({ id: "c", name: "gamma" });
  await items.upsert({ id: "c", name: "gamma2" });
  assert.equal((await items.getById("c"))?.name, "gamma2");

  assert.equal(await items.remove("a"), true);
  assert.equal(await items.remove("a"), false);
  await assert.rejects(items.update("missing", { name: "x" }), NotFoundError);

  const raw = JSON.parse(await readFile(path.join(dir, "items.json"), "utf8")) as {
    collection: string;
    version: number;
    records: Row[];
  };
  assert.equal(raw.collection, "items");
  assert.equal(raw.version, 1);
  assert.deepEqual(
    raw.records.map((row) => row.id),
    ["b", "c"],
  );
});
