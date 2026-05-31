import type {
  BenchmarkRunner,
  ProgressCallback,
  WorkerMessage,
  WorkerResult,
} from './BenchmarkRunner';
import { runOneConfig, type RunOneConfigDeps } from './runOneConfig';

/**
 * Executes `runOneConfig` in the same realm as the caller. Used in Vitest
 * where `jsdom` has no real Worker implementation, and for deterministic
 * integration tests of `ExperimentController`.
 *
 * Lies only about parallelism — the measurement semantics are identical to
 * the real worker. Runtime `onProgress` callback overrides any `onProgress`
 * baked into the injected deps.
 */
export class InlineWorkerRunner implements BenchmarkRunner {
  constructor(private readonly deps: RunOneConfigDeps) {}

  async run(message: WorkerMessage, onProgress?: ProgressCallback): Promise<WorkerResult> {
    const deps = onProgress ? { ...this.deps, onProgress } : this.deps;
    return runOneConfig(message.config, deps);
  }

  terminate(): void {
    // nothing to clean up
  }
}
