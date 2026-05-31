import type { MeasuredRun } from '../instrumentation';

import type {
  MeasurementRecord,
  ProgressCallback,
  ProgressPhase,
  WorkerResult,
} from './BenchmarkRunner';
import { bootstrapCi95, percentile } from './Statistics';
import type { TestConfig } from './TestMatrix';

/**
 * Phase 10.6 — refuses to record measurements from a scope that
 * exposes `document`. Workers do not have a DOM; main-thread scopes
 * do. A refactor that accidentally moves measurement off-worker should
 * fail loudly here rather than silently tainting the dataset.
 */
export function assertWorkerScope(): void {
  const hasDocument = (globalThis as { document?: unknown }).document !== undefined;
  if (hasDocument) {
    throw new Error(
      'runOneConfig invoked outside a worker scope — measurements would be ' +
        'contaminated by main-thread contention. See Phase 10.6.',
    );
  }
}

export interface GcObserverHandle {
  start(): boolean;
  stop(): boolean | null;
}

/**
 * Adaptive measurement stopping (Phase 14.4). After the base 30-run
 * phase, `runOneConfig` keeps measuring until the BCa 95 % CI's
 * relative half-width drops below `relCiWidthThreshold` OR it reaches
 * `maxIterations` (hard cap). Honours the existing "escalate to 100
 * if sub-millisecond" rule as a lower bound on the escalation target.
 */
export interface AdaptiveStoppingOptions {
  readonly relCiWidthThreshold: number;
  readonly maxIterations: number;
  /** Number of iterations between CI-width checks. Default 10. */
  readonly checkEvery?: number;
  /** Seed for the bootstrap used during in-flight CI checks. */
  readonly bootstrapSeed: number;
}

export interface RunOneConfigDeps {
  /**
   * Invoke the engine once and return a measured run whose output is the
   * serialized bytes used for hash / parity comparison. Dispatcher's job.
   */
  execute: (config: TestConfig) => MeasuredRun<Uint8Array>;
  /** Sleep for the given milliseconds. Tests can plug in `() => Promise.resolve()`. */
  sleep: (ms: number) => Promise<void>;
  /** SHA-256 (or equivalent) of the output bytes. Tests can swap in a stub. */
  hash: (bytes: Uint8Array) => Uint8Array;
  /** Optional progress callback, invoked at each phase boundary. */
  onProgress?: ProgressCallback;
  /**
   * Phase 10.5 — brackets each measurement iteration; when provided
   * and the host supports `gc` entries, the recorded `gcDuring` flag
   * reflects whether any collection happened during that iteration.
   */
  gcObserver?: GcObserverHandle;
  /**
   * Phase 10.6 — invoked once before any measurement executes.
   * Implementations throw if `runOneConfig` is invoked outside a
   * worker scope, so regressions that accidentally move work onto the
   * main thread fail loudly instead of silently recording bad data.
   */
  assertWorkerScope?: () => void;
  /**
   * Phase 14.4 — keep measuring past the base count until the CI
   * width criterion is met or `maxIterations` is reached.
   */
  adaptiveStopping?: AdaptiveStoppingOptions;
}

/**
 * Drives one `TestConfig` through: cold run → warm-up → measurement runs,
 * optionally escalating to 100 runs when median compute is sub-millisecond.
 * Produces a `WorkerResult` suitable for cross-worker `postMessage` transport.
 *
 * Shared between `InlineWorkerRunner` (tests) and the real `benchmark.worker.ts`.
 */
export async function runOneConfig(
  config: TestConfig,
  deps: RunOneConfigDeps,
): Promise<WorkerResult> {
  const emit = (phase: ProgressPhase, current: number, total: number): void => {
    deps.onProgress?.({ configId: config.id, phase, current, total });
  };
  const measureOne = (): {
    record: MeasurementRecord;
    output: Uint8Array;
  } => {
    const observerActive = deps.gcObserver?.start() ?? false;
    const r = deps.execute(config);
    const gcDuring = observerActive ? (deps.gcObserver?.stop() ?? null) : null;
    return {
      record: { timings: r.timings, heap: r.heap, gcDuring },
      output: r.output,
    };
  };
  try {
    deps.assertWorkerScope?.();
    const runs: MeasurementRecord[] = [];

    // 1. Cold run — discarded.
    emit('cold', 0, 1);
    deps.execute(config);
    emit('cold', 1, 1);
    await deps.sleep(config.cooldownMs);

    // 2. Warm-up runs — discarded.
    for (let i = 0; i < config.iterations.warmup; i++) {
      emit('warmup', i, config.iterations.warmup);
      deps.execute(config);
      await deps.sleep(config.cooldownMs);
    }
    emit('warmup', config.iterations.warmup, config.iterations.warmup);

    // 3. Measurement runs — recorded.
    let lastOutput: Uint8Array = new Uint8Array(0);
    const baseMeasure = config.iterations.measure;
    emit('measure', 0, baseMeasure);
    for (let i = 0; i < baseMeasure; i++) {
      const { record, output } = measureOne();
      runs.push(record);
      lastOutput = output;
      emit('measure', i + 1, baseMeasure);
      if (i < baseMeasure - 1) await deps.sleep(config.cooldownMs);
    }

    // 4. Timer-floor escalation — CLAUDE.md §Iteration pattern.
    if (baseMeasure === 30) {
      const medianCompute = median(runs.map((r) => r.timings.computeMs));
      if (medianCompute < 1) {
        const escalatedTotal = 100;
        for (let i = 0; i < 70; i++) {
          await deps.sleep(config.cooldownMs);
          const { record, output } = measureOne();
          runs.push(record);
          lastOutput = output;
          emit('measure', baseMeasure + i + 1, escalatedTotal);
        }
      }
    }

    // 5. Adaptive stopping — continue until CI width drops below the
    // campaign's threshold or the iteration cap is reached.
    const adaptive = deps.adaptiveStopping;
    if (adaptive && runs.length < adaptive.maxIterations) {
      const checkEvery = adaptive.checkEvery ?? 10;
      while (runs.length < adaptive.maxIterations) {
        const samples = runs.map((r) => r.timings.computeMs);
        if (samples.length >= Math.max(30, checkEvery)) {
          const sorted = [...samples].sort((a, b) => a - b);
          const median = percentile(sorted, 0.5);
          const [lo, hi] = bootstrapCi95(sorted, adaptive.bootstrapSeed);
          const relWidth = median > 0 ? (hi - lo) / median : 0;
          if (relWidth > 0 && relWidth <= adaptive.relCiWidthThreshold) break;
        }
        await deps.sleep(config.cooldownMs);
        const { record, output } = measureOne();
        runs.push(record);
        lastOutput = output;
        emit('measure', runs.length, adaptive.maxIterations);
        if (runs.length % checkEvery !== 0 && runs.length !== adaptive.maxIterations) {
          continue;
        }
      }
    }

    return {
      configId: config.id,
      runs,
      outputHash: bytesToHex(deps.hash(lastOutput)),
      outputBytes: lastOutput,
      status: 'ok',
    };
  } catch (err) {
    return {
      configId: config.id,
      runs: [],
      outputHash: '',
      outputBytes: new Uint8Array(0),
      status: 'error',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  return n % 2 === 0 ? (sorted[n / 2 - 1]! + sorted[n / 2]!) / 2 : sorted[(n - 1) / 2]!;
}

function bytesToHex(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) {
    s += bytes[i]!.toString(16).padStart(2, '0');
  }
  return s;
}
