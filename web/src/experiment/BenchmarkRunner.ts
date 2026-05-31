import type { HeapReading, PhaseTimings } from '../instrumentation';

import type { TestConfig } from './TestMatrix';

/** One row of per-run measurements from the measurement phase. */
export interface MeasurementRecord {
  readonly timings: PhaseTimings;
  readonly heap: HeapReading;
  /**
   * Phase 10.5 — GC observability. `true`/`false` when the worker
   * had an active GC observer (Chromium with the experimental flag);
   * `null` when the observer was unavailable on this host.
   */
  readonly gcDuring: boolean | null;
}

/** Terminal state of a single configuration — `error` means the runner threw. */
export type RunStatus = 'ok' | 'error';

/** Lifecycle phase inside a single TestConfig run. */
export type ProgressPhase = 'cold' | 'warmup' | 'measure';

/**
 * Fired by the runner after every iteration so the UI can draw a progress bar.
 * `current` / `total` are 1-based within the given `phase`.
 */
export interface ProgressEvent {
  readonly configId: string;
  readonly phase: ProgressPhase;
  readonly current: number;
  readonly total: number;
}

/** Subscriber signature for `BenchmarkRunner.run(...)`. */
export type ProgressCallback = (event: ProgressEvent) => void;

/**
 * Adaptive stopping options forwarded into the worker so the
 * measurement loop can extend the 30-run baseline until the BCa CI
 * width criterion is met. Optional — omit for the classic fixed
 * iteration protocol.
 */
export interface WorkerAdaptiveStopping {
  readonly relCiWidthThreshold: number;
  readonly maxIterations: number;
  readonly checkEvery?: number;
  readonly bootstrapSeed: number;
}

/** Payload posted to a benchmark runner for a single configuration. */
export interface WorkerMessage {
  readonly config: TestConfig;
  readonly adaptiveStopping?: WorkerAdaptiveStopping;
}

/** Reply posted back after the runner finishes one configuration. */
export interface WorkerResult {
  readonly configId: string;
  readonly runs: readonly MeasurementRecord[];
  /** Hex-encoded SHA-256 of the last recorded output — used for JS↔Wasm parity. */
  readonly outputHash: string;
  /** Raw output bytes of the last recorded run, used for tolerance-based parity (image). */
  readonly outputBytes: Uint8Array;
  readonly status: RunStatus;
  readonly error?: string;
}

/**
 * Opaque boundary between the experiment controller and however the actual
 * measurement is executed. Real implementations spawn a fresh Web Worker per
 * configuration; test implementations run inline in the same realm.
 */
export interface BenchmarkRunner {
  run(message: WorkerMessage, onProgress?: ProgressCallback): Promise<WorkerResult>;
  terminate(): void;
}

/** Creates a fresh `BenchmarkRunner` per configuration — injected for tests. */
export type RunnerFactory = () => BenchmarkRunner;
