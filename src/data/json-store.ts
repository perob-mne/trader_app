import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  assertCollectionName,
  DuplicateIdError,
  NotFoundError,
  StoreSchemaError,
  type Collection,
  type Identified,
  type Store,
} from "./store.js";

const SCHEMA_VERSION = 1;

type Envelope<T> = {
  collection: string;
  version: number;
  records: T[];
};

const writeChains = new Map<string, Promise<void>>();

function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const previous = writeChains.get(key) ?? Promise.resolve();
  const run = previous.then(fn, fn);
  writeChains.set(
    key,
    run.then(
      () => undefined,
      () => undefined,
    ),
  );
  return run;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

/**
 * File-backed store: `dir/<collection>.json`.
 *
 * Swap path: keep this class behind `Store`. A Postgres adapter would use the
 * same Collection methods against tables named after collections. Domain logic
 * must not import this file.
 */
export class JsonFileStore implements Store {
  constructor(private readonly dir: string) {}

  collection<T extends Identified>(name: string): Collection<T> {
    assertCollectionName(name);
    return new JsonCollection<T>(this.dir, name);
  }
}

class JsonCollection<T extends Identified> implements Collection<T> {
  private readonly file: string;

  constructor(
    dir: string,
    private readonly name: string,
  ) {
    this.file = path.join(dir, `${name}.json`);
  }

  async list(): Promise<T[]> {
    const { records } = await this.read();
    return clone(records);
  }

  async getById(id: string): Promise<T | undefined> {
    const { records } = await this.read();
    const found = records.find((record) => record.id === id);
    return found === undefined ? undefined : clone(found);
  }

  async insert(record: T): Promise<T> {
    this.assertId(record.id);
    return this.mutate((records) => {
      if (records.some((existing) => existing.id === record.id)) {
        throw new DuplicateIdError(this.name, record.id);
      }
      records.push(clone(record));
      return clone(record);
    });
  }

  async update(id: string, patch: Partial<Omit<T, "id">>): Promise<T> {
    this.assertId(id);
    return this.mutate((records) => {
      const index = records.findIndex((record) => record.id === id);
      if (index < 0) {
        throw new NotFoundError(this.name, id);
      }
      const current = records[index];
      if (current === undefined) {
        throw new NotFoundError(this.name, id);
      }
      const next = { ...current, ...patch, id: current.id };
      records[index] = next;
      return clone(next);
    });
  }

  async upsert(record: T): Promise<T> {
    this.assertId(record.id);
    return this.mutate((records) => {
      const index = records.findIndex((existing) => existing.id === record.id);
      const next = clone(record);
      if (index < 0) {
        records.push(next);
      } else {
        records[index] = next;
      }
      return clone(next);
    });
  }

  async remove(id: string): Promise<boolean> {
    this.assertId(id);
    return this.mutate((records) => {
      const index = records.findIndex((record) => record.id === id);
      if (index < 0) return false;
      records.splice(index, 1);
      return true;
    });
  }

  private assertId(id: string): void {
    if (typeof id !== "string" || id.trim() === "") {
      throw new StoreSchemaError(`Record id must be a non-empty string in "${this.name}"`);
    }
  }

  private mutate<R>(fn: (records: T[]) => R): Promise<R> {
    return withLock(this.file, async () => {
      const envelope = await this.read();
      const result = fn(envelope.records);
      envelope.records.sort((a, b) => a.id.localeCompare(b.id));
      await this.write(envelope);
      return result;
    });
  }

  private async read(): Promise<Envelope<T>> {
    let text: string;
    try {
      text = await readFile(this.file, "utf8");
    } catch (error) {
      if (isNotFound(error)) {
        return { collection: this.name, version: SCHEMA_VERSION, records: [] };
      }
      throw error;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new StoreSchemaError(`Collection file is not valid JSON: ${this.file}`);
    }
    return parseEnvelope<T>(parsed, this.name, this.file);
  }

  private async write(envelope: Envelope<T>): Promise<void> {
    await mkdir(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    const body = `${JSON.stringify(envelope, null, 2)}\n`;
    await writeFile(tmp, body, "utf8");
    await rename(tmp, this.file);
  }
}

function parseEnvelope<T extends Identified>(
  value: unknown,
  name: string,
  file: string,
): Envelope<T> {
  if (value === null || typeof value !== "object") {
    throw new StoreSchemaError(`Collection envelope must be an object: ${file}`);
  }
  const raw = value as Record<string, unknown>;
  if (raw.collection !== name) {
    throw new StoreSchemaError(
      `Collection file "${file}" has collection "${String(raw.collection)}", expected "${name}"`,
    );
  }
  if (raw.version !== SCHEMA_VERSION) {
    throw new StoreSchemaError(
      `Unsupported schema version ${String(raw.version)} in ${file} (expected ${SCHEMA_VERSION})`,
    );
  }
  if (!Array.isArray(raw.records)) {
    throw new StoreSchemaError(`Collection file must have a records array: ${file}`);
  }
  for (const record of raw.records) {
    if (record === null || typeof record !== "object" || !("id" in record)) {
      throw new StoreSchemaError(`Every record in ${file} must be an object with an id`);
    }
    const id = (record as Identified).id;
    if (typeof id !== "string" || id.trim() === "") {
      throw new StoreSchemaError(`Every record in ${file} must have a non-empty string id`);
    }
  }
  return {
    collection: name,
    version: SCHEMA_VERSION,
    records: raw.records as T[],
  };
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
