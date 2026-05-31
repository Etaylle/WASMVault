import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction } from 'idb';

import type { CampaignRepository, StoredCampaign } from '../experiment/campaigns';

import type { RunRepository } from './RunRepository';
import { SCHEMA_VERSION } from './schemas';
import type {
  RunMetadata,
  SavedRun,
  StoredConfigResult,
  StoredEnvironment,
  StoredMeasurement,
  StoredRun,
} from './schemas';

export const DEFAULT_DB_NAME = 'wasmvault';

interface WasmVaultSchema extends DBSchema {
  environments: {
    key: string;
    value: StoredEnvironment;
  };
  runs: {
    key: string;
    value: StoredRun;
    indexes: { byCreatedAt: number; byCampaignId: string };
  };
  configResults: {
    key: [string, string];
    value: StoredConfigResult;
    indexes: { byRunId: string };
  };
  measurements: {
    key: [string, string, number];
    value: StoredMeasurement;
    indexes: { byRunId: string; byRunConfig: [string, string] };
  };
  campaigns: {
    key: string;
    value: StoredCampaign;
    indexes: { byStatus: string; byCreatedAt: number };
  };
}

/**
 * Persistent repository backed by IndexedDB via the `idb` wrapper. Schema
 * version 1. Adding or renaming stores/indexes requires bumping
 * `SCHEMA_VERSION` and extending the `upgrade()` handler below.
 */
export class IndexedDBRunRepository implements RunRepository {
  constructor(private readonly db: IDBPDatabase<WasmVaultSchema>) {}

  static async open(name: string = DEFAULT_DB_NAME): Promise<IndexedDBRunRepository> {
    const db = await openDB<WasmVaultSchema>(name, SCHEMA_VERSION, {
      upgrade(db, oldVersion, _newVersion, tx) {
        // Version 0 → 1: create all stores.
        if (oldVersion < 1) {
          db.createObjectStore('environments', { keyPath: 'id' });
          const runs = db.createObjectStore('runs', { keyPath: 'id' });
          runs.createIndex('byCreatedAt', 'createdAt');
          const configs = db.createObjectStore('configResults', {
            keyPath: ['runId', 'configId'],
          });
          configs.createIndex('byRunId', 'runId');
          const measurements = db.createObjectStore('measurements', {
            keyPath: ['runId', 'configId', 'iteration'],
          });
          measurements.createIndex('byRunId', 'runId');
          measurements.createIndex('byRunConfig', ['runId', 'configId']);
        }
        // Version 1 → 2 (Phase 14.4): add campaigns store +
        // `byCampaignId` index on runs so we can list runs for a
        // given campaign without a full scan.
        if (oldVersion < 2) {
          const campaigns = db.createObjectStore('campaigns', { keyPath: 'id' });
          campaigns.createIndex('byStatus', 'status');
          campaigns.createIndex('byCreatedAt', 'createdAt');
          const runsStore = tx.objectStore('runs');
          runsStore.createIndex('byCampaignId', 'campaignId');
        }
      },
    });
    return new IndexedDBRunRepository(db);
  }

  /**
   * Bolt-on `CampaignRepository` implementation sharing the same
   * database as the runs themselves, so a single `idb` handle is
   * enough for the campaign orchestrator.
   */
  campaignRepository(): CampaignRepository {
    const db = this.db;
    return {
      async create(campaign) {
        await db.put('campaigns', campaign);
      },
      async update(id, patch) {
        const existing = await db.get('campaigns', id);
        if (!existing) throw new Error(`campaign ${id} not found`);
        const merged: StoredCampaign = { ...existing, ...patch } as StoredCampaign;
        await db.put('campaigns', merged);
      },
      async get(id) {
        return (await db.get('campaigns', id)) ?? null;
      },
      async list() {
        const all = await db.getAll('campaigns');
        return all.sort((a, b) => b.createdAt - a.createdAt);
      },
      async delete(id) {
        await db.delete('campaigns', id);
      },
    };
  }

  close(): void {
    this.db.close();
  }

  async saveRun(run: SavedRun): Promise<void> {
    const tx = this.db.transaction(
      ['environments', 'runs', 'configResults', 'measurements'],
      'readwrite',
    );
    await this.deleteConfigsAndMeasurements(tx, run.run.id);
    await tx.objectStore('environments').put(run.environment);
    await tx.objectStore('runs').put(run.run);
    for (const cfg of run.configs) {
      await tx.objectStore('configResults').put(cfg);
    }
    for (const m of run.measurements) {
      await tx.objectStore('measurements').put(m);
    }
    await tx.done;
  }

  async getRun(runId: string): Promise<SavedRun | null> {
    const tx = this.db.transaction(
      ['environments', 'runs', 'configResults', 'measurements'],
      'readonly',
    );
    const run = await tx.objectStore('runs').get(runId);
    if (!run) {
      await tx.done;
      return null;
    }
    const environment = await tx.objectStore('environments').get(run.environmentId);
    if (!environment) {
      await tx.done;
      return null;
    }
    const configs = await tx.objectStore('configResults').index('byRunId').getAll(runId);
    const measurements = await tx.objectStore('measurements').index('byRunId').getAll(runId);
    await tx.done;
    return { run, environment, configs, measurements };
  }

  async listRuns(): Promise<RunMetadata[]> {
    const tx = this.db.transaction(['runs', 'configResults'], 'readonly');
    const runs = await tx.objectStore('runs').getAll();
    const metadata: RunMetadata[] = [];
    for (const r of runs) {
      const configCount = await tx.objectStore('configResults').index('byRunId').count(r.id);
      metadata.push({
        runId: r.id,
        createdAt: r.createdAt,
        environmentId: r.environmentId,
        configCount,
        masterSeed: r.masterSeed,
      });
    }
    await tx.done;
    metadata.sort((a, b) => b.createdAt - a.createdAt);
    return metadata;
  }

  async deleteRun(runId: string): Promise<void> {
    const tx = this.db.transaction(['runs', 'configResults', 'measurements'], 'readwrite');
    await tx.objectStore('runs').delete(runId);
    await this.deleteConfigsAndMeasurements(tx, runId);
    await tx.done;
  }

  async getEnvironment(environmentId: string): Promise<StoredEnvironment | null> {
    return (await this.db.get('environments', environmentId)) ?? null;
  }

  private async deleteConfigsAndMeasurements(
    tx: IDBPTransaction<
      WasmVaultSchema,
      ('environments' | 'runs' | 'configResults' | 'measurements')[],
      'readwrite'
    >,
    runId: string,
  ): Promise<void> {
    const configStore = tx.objectStore('configResults');
    const configKeys = await configStore.index('byRunId').getAllKeys(runId);
    for (const key of configKeys) {
      await configStore.delete(key);
    }
    const measurementStore = tx.objectStore('measurements');
    const measurementKeys = await measurementStore.index('byRunId').getAllKeys(runId);
    for (const key of measurementKeys) {
      await measurementStore.delete(key);
    }
  }
}
