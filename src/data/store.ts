/**
 * Persistence port. Domain code and later app services depend on this
 * interface, never on JsonFileStore or a SQL client.
 *
 * A later PostgresStore (or similar) should implement the same Collection
 * contract: collection name → table, record id → primary key, same errors.
 */

export class StoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class DuplicateIdError extends StoreError {
  constructor(
    readonly collection: string,
    readonly id: string,
  ) {
    super(`Duplicate id "${id}" in collection "${collection}"`);
  }
}

export class NotFoundError extends StoreError {
  constructor(
    readonly collection: string,
    readonly id: string,
  ) {
    super(`No record "${id}" in collection "${collection}"`);
  }
}

export class StoreSchemaError extends StoreError {
  constructor(message: string) {
    super(message);
  }
}

export interface Identified {
  id: string;
}

export interface Collection<T extends Identified> {
  list(): Promise<T[]>;
  getById(id: string): Promise<T | undefined>;
  insert(record: T): Promise<T>;
  update(id: string, patch: Partial<Omit<T, "id">>): Promise<T>;
  upsert(record: T): Promise<T>;
  /** Returns false when the id was already absent (idempotent). */
  remove(id: string): Promise<boolean>;
}

export interface Store {
  collection<T extends Identified>(name: string): Collection<T>;
}

export const COLLECTION_NAME = /^[a-z][a-z0-9_]*$/;

export function assertCollectionName(name: string): void {
  if (!COLLECTION_NAME.test(name)) {
    throw new StoreSchemaError(
      `Collection name "${name}" must match ${COLLECTION_NAME} so it can map to a SQL table later`,
    );
  }
}
