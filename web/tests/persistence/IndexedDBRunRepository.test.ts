import '../helpers/indexedDBSetup';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  DEFAULT_DB_NAME,
  IndexedDBRunRepository,
} from '../../src/persistence/IndexedDBRunRepository';
import { SCHEMA_VERSION } from '../../src/persistence/schemas';
import { runRepositoryContractSpecs } from '../helpers/runRepositoryContract';

// Each contract test gets a unique DB name so fake-indexeddb instances don't
// bleed state across tests (fake-indexeddb persists DBs in-memory per name).
let dbCounter = 0;

async function freshRepository(): Promise<IndexedDBRunRepository> {
  dbCounter += 1;
  return IndexedDBRunRepository.open(`${DEFAULT_DB_NAME}-test-${dbCounter}`);
}

runRepositoryContractSpecs('IndexedDBRunRepository', freshRepository);

describe('IndexedDBRunRepository — schema & lifecycle', () => {
  let repo: IndexedDBRunRepository | null = null;

  beforeEach(async () => {
    repo = await freshRepository();
  });

  afterEach(() => {
    repo?.close();
    repo = null;
  });

  it('opens at SCHEMA_VERSION = 2 and creates all five object stores', async () => {
    // Indirect check via a no-op transaction — if the store is missing, the
    // transaction throws. We access the underlying IDBPDatabase via the
    // runtime structure (not public API) only for this sanity check.
    const db = (repo as unknown as { db: IDBDatabase }).db;
    expect(SCHEMA_VERSION).toBe(2);
    expect(db.version).toBe(2);
    const names = Array.from(db.objectStoreNames).sort();
    expect(names).toEqual(['campaigns', 'configResults', 'environments', 'measurements', 'runs']);
  });
});
