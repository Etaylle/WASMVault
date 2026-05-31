import type { RunMetadata, SavedRun, StoredEnvironment } from './schemas';

/**
 * Persistence contract for experiment runs. Two implementations:
 * `IndexedDBRunRepository` for production (via `idb`) and
 * `InMemoryRunRepository` for tests + UI mocking.
 *
 * Every method is asynchronous so the IDB impl can use Promises idiomatically.
 * `listRuns` must return runs sorted by `createdAt` descending.
 * `deleteRun` must cascade-delete the matching configs + measurements.
 */
export interface RunRepository {
  saveRun(run: SavedRun): Promise<void>;
  getRun(runId: string): Promise<SavedRun | null>;
  listRuns(): Promise<RunMetadata[]>;
  deleteRun(runId: string): Promise<void>;
  getEnvironment(environmentId: string): Promise<StoredEnvironment | null>;
}
