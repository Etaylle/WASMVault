import { beforeEach, describe, expect, it } from 'vitest';

import type { RunRepository } from '../../src/persistence/RunRepository';

import { makeFakeSavedRun } from './fakeRun';

/**
 * Shared contract suite — runs identically against `InMemoryRunRepository`
 * and `IndexedDBRunRepository`. The factory is async so callers can open the
 * IDB connection before each test.
 */
export function runRepositoryContractSpecs(
  label: string,
  factory: () => Promise<RunRepository>,
): void {
  describe(`${label} — RunRepository contract`, () => {
    let repo: RunRepository;

    beforeEach(async () => {
      repo = await factory();
    });

    it('saves + reloads a run byte-for-byte', async () => {
      const run = makeFakeSavedRun();
      await repo.saveRun(run);
      const loaded = await repo.getRun(run.run.id);
      expect(loaded).toEqual(run);
    });

    it('returns null for an unknown run id', async () => {
      const loaded = await repo.getRun('does-not-exist');
      expect(loaded).toBeNull();
    });

    it('listRuns returns metadata sorted descending by createdAt', async () => {
      const a = makeFakeSavedRun({ runId: 'run-a', createdAt: 1_000 });
      const b = makeFakeSavedRun({ runId: 'run-b', createdAt: 3_000 });
      const c = makeFakeSavedRun({ runId: 'run-c', createdAt: 2_000 });
      await repo.saveRun(a);
      await repo.saveRun(b);
      await repo.saveRun(c);
      const listed = await repo.listRuns();
      expect(listed.map((m) => m.runId)).toEqual(['run-b', 'run-c', 'run-a']);
      expect(listed[0]!.configCount).toBe(b.configs.length);
    });

    it('deleteRun removes run + configs + measurements', async () => {
      const run = makeFakeSavedRun();
      await repo.saveRun(run);
      await repo.deleteRun(run.run.id);
      expect(await repo.getRun(run.run.id)).toBeNull();
      expect(await repo.listRuns()).toEqual([]);
    });

    it('deleteRun does NOT remove the shared environment', async () => {
      const run = makeFakeSavedRun();
      await repo.saveRun(run);
      await repo.deleteRun(run.run.id);
      const env = await repo.getEnvironment(run.environment.id);
      expect(env).not.toBeNull();
      expect(env!.id).toBe(run.environment.id);
    });

    it('getEnvironment returns stored environment or null', async () => {
      const run = makeFakeSavedRun();
      await repo.saveRun(run);
      expect(await repo.getEnvironment(run.environment.id)).toEqual(run.environment);
      expect(await repo.getEnvironment('does-not-exist')).toBeNull();
    });

    it('mutating the saved object after save does not leak into storage', async () => {
      const run = makeFakeSavedRun();
      await repo.saveRun(run);
      // Attempt to mutate the caller's reference.
      const mutable = run.configs[0] as unknown as { outputHash: string };
      mutable.outputHash = 'TAMPERED';
      const loaded = await repo.getRun(run.run.id);
      expect(loaded!.configs[0]!.outputHash).toBe('ab'.repeat(32));
    });

    it('mutating the loaded object does not leak back into storage', async () => {
      const run = makeFakeSavedRun();
      await repo.saveRun(run);
      const loaded = await repo.getRun(run.run.id);
      const mutable = loaded!.configs[0] as unknown as { outputHash: string };
      mutable.outputHash = 'TAMPERED';
      const reloaded = await repo.getRun(run.run.id);
      expect(reloaded!.configs[0]!.outputHash).toBe('ab'.repeat(32));
    });

    it('overwriting the same runId replaces the contents', async () => {
      const first = makeFakeSavedRun({
        configs: [{ id: 'sort:quicksort:1024:random:js', measureCount: 3 }],
      });
      const second = makeFakeSavedRun({
        configs: [
          { id: 'sort:mergesort:1024:random:js', measureCount: 5 },
          { id: 'sort:mergesort:1024:random:wasm', measureCount: 5 },
        ],
      });
      await repo.saveRun(first);
      await repo.saveRun(second);
      const loaded = await repo.getRun(second.run.id);
      expect(loaded!.configs).toHaveLength(2);
      expect(loaded!.measurements).toHaveLength(10);
    });
  });
}
