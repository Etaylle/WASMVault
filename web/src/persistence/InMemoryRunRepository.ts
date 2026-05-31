import type { RunRepository } from './RunRepository';
import type {
  RunMetadata,
  SavedRun,
  StoredConfigResult,
  StoredEnvironment,
  StoredMeasurement,
  StoredRun,
} from './schemas';

/**
 * Map-backed repository. Used in tests and as a drop-in for UI contexts that
 * don't need durability (e.g., an ephemeral "preview" mode in Phase 8).
 *
 * Structurally identical to `IndexedDBRunRepository` by contract — the same
 * test suite runs against both. Deep-clones on save / load so callers can't
 * mutate internal state.
 */
export class InMemoryRunRepository implements RunRepository {
  private readonly environments = new Map<string, StoredEnvironment>();
  private readonly runs = new Map<string, StoredRun>();
  private readonly configs = new Map<string, StoredConfigResult[]>();
  private readonly measurements = new Map<string, StoredMeasurement[]>();

  async saveRun(run: SavedRun): Promise<void> {
    const clone = structuredClone(run) as SavedRun;
    this.environments.set(clone.environment.id, clone.environment);
    this.runs.set(clone.run.id, clone.run);
    this.configs.set(clone.run.id, [...clone.configs]);
    this.measurements.set(clone.run.id, [...clone.measurements]);
  }

  async getRun(runId: string): Promise<SavedRun | null> {
    const run = this.runs.get(runId);
    if (!run) return null;
    const environment = this.environments.get(run.environmentId);
    if (!environment) return null;
    const saved: SavedRun = {
      run,
      environment,
      configs: this.configs.get(runId) ?? [],
      measurements: this.measurements.get(runId) ?? [],
    };
    return structuredClone(saved) as SavedRun;
  }

  async listRuns(): Promise<RunMetadata[]> {
    const result: RunMetadata[] = [];
    for (const run of this.runs.values()) {
      result.push({
        runId: run.id,
        createdAt: run.createdAt,
        environmentId: run.environmentId,
        configCount: this.configs.get(run.id)?.length ?? 0,
        masterSeed: run.masterSeed,
      });
    }
    result.sort((a, b) => b.createdAt - a.createdAt);
    return result;
  }

  async deleteRun(runId: string): Promise<void> {
    this.runs.delete(runId);
    this.configs.delete(runId);
    this.measurements.delete(runId);
    // Environments are shared across runs — leave them.
  }

  async getEnvironment(environmentId: string): Promise<StoredEnvironment | null> {
    const env = this.environments.get(environmentId);
    return env ? (structuredClone(env) as StoredEnvironment) : null;
  }
}
