import type { RunStatus } from '../experiment/BenchmarkRunner';
import type {
  ConfigStats,
  GroupComparison,
  ParityStatus,
} from '../experiment/ExperimentController';
import type { PreFlightReport } from '../experiment/preFlight';
import type { ShapiroWilkResult } from '../experiment/Statistics';
import type { MatrixParams, TestConfig } from '../experiment/TestMatrix';

import type { AppVersion } from './appVersion';

export const SCHEMA_VERSION = 2 as const;

export interface WasmFeatures {
  readonly simd: boolean;
  readonly threads: boolean;
  readonly bulkMemory: boolean;
  readonly referenceTypes: boolean;
}

/** Host environment at run time. Identified by a content hash of all fields except `id`. */
export interface StoredEnvironment {
  readonly id: string;
  readonly capturedAt: number; // epoch ms
  readonly userAgent: string;
  readonly platform: string;
  readonly cpuCores: number;
  readonly deviceMemoryGB: number | null;
  readonly screenResolution: string;
  readonly devicePixelRatio: number;
  readonly wasmFeatures: WasmFeatures;
  readonly crossOriginIsolated: boolean;
  /**
   * Measured `performance.now()` resolution in nanoseconds (Phase 10.2).
   * `null` if the probe timed out — treat as "unknown, do not trust
   * sub-millisecond measurements from this session".
   */
  readonly timerResolutionNs: number | null;
  /**
   * Observed coefficient of variation of the startup contention probe
   * (Phase 10.3). `null` if the probe could not run.
   */
  readonly contentionCv: number | null;
  /**
   * True when `contentionCv` exceeds the hardening threshold (default
   * 10 %). Signals that CPU jitter at startup would blur timings.
   */
  readonly contended: boolean;
  /**
   * True when the current host exposes `PerformanceObserver` for `gc`
   * entries (Chrome + `--enable-experimental-web-platform-features`).
   * `false` on every other host — the benchmark still runs, but the
   * per-iteration `gcDuring` flag will always be `null`.
   */
  readonly gcObserverAvailable: boolean;
}

/** Top-level row for one execution of the ExperimentController. */
export interface StoredRun {
  readonly id: string;
  readonly createdAt: number; // epoch ms
  readonly environmentId: string;
  readonly masterSeed: number;
  readonly matrixParamsSnapshot: MatrixParams;
  /**
   * Phase 11.1/11.2 — code provenance captured at run-save time.
   * `null` on rows saved before provenance tracking was added.
   */
  readonly appVersion: AppVersion | null;
  /**
   * Phase 11.4 — `runId` of the original run this run was replayed
   * from. `null` for original runs (i.e. not replays).
   */
  readonly replayOf: string | null;
  /**
   * Phase 12 — per-parity-group JS-vs-Wasm comparisons with effect
   * sizes, Mann-Whitney U + BH-adjusted p-values, and Noether power.
   * `null` on rows saved before Phase 12 instrumentation existed.
   */
  readonly groupComparisons: readonly GroupComparison[] | null;
  /**
   * Phase 14.5 — pre-flight checklist responses captured before the
   * run started. `null` on rows saved before the checklist existed
   * (and on tests that bypass the modal).
   */
  readonly preFlight: PreFlightReport | null;
  /**
   * Phase 14.4 — id of the campaign that drove this run, when the run
   * was produced by the campaign orchestrator. `null` for standalone
   * single-preset runs.
   */
  readonly campaignId: string | null;
}

export interface StoredConfigResult {
  readonly runId: string;
  readonly configId: string;
  readonly config: TestConfig;
  readonly stats: ConfigStats;
  readonly outlierFlags: readonly boolean[];
  readonly outputHash: string;
  readonly parityStatus: ParityStatus;
  readonly status: RunStatus;
  /** Phase 10.3 — contention probe flag at the moment this config ran. */
  readonly contended: boolean;
  /** Phase 10.4 — thermal-drift regression slope at this point in the session. */
  readonly thermalTrend: number | null;
  /**
   * Phase 12.4 — Shapiro-Wilk normality test on this config's compute
   * timings (30 or 100 samples). `null` if the sample was too small.
   */
  readonly normality: ShapiroWilkResult | null;
  readonly error?: string;
}

/** One measurement iteration, flattened out so CSV export can cursor-scan the store. */
export interface StoredMeasurement {
  readonly runId: string;
  readonly configId: string;
  readonly iteration: number;
  readonly transferInMs: number;
  readonly computeMs: number;
  readonly transferOutMs: number;
  readonly heapBefore: number | null;
  readonly heapAfter: number | null;
  readonly peakHeap: number | null;
  /**
   * Phase 10.5 — `true` when the GC observer recorded a collection
   * during this iteration, `false` when it did not, `null` when the
   * observer is unavailable on this host.
   */
  readonly gcDuring: boolean | null;
  /**
   * Phase 16 — total Wasm linear-memory size (bytes) at the end of
   * this iteration's `transferOut` phase. `null` for JS-side configs.
   */
  readonly wasmMemoryBytes: number | null;
  /**
   * Phase 16 — bytes the Wasm linear memory grew during this single
   * iteration. `null` for JS-side configs.
   */
  readonly wasmMemoryGrowth: number | null;
}

/** A complete run as loaded from / saved to the repository. */
export interface SavedRun {
  readonly run: StoredRun;
  readonly environment: StoredEnvironment;
  readonly configs: readonly StoredConfigResult[];
  readonly measurements: readonly StoredMeasurement[];
}

/** Lightweight row for the run-list UI — avoids pulling configs/measurements. */
export interface RunMetadata {
  readonly runId: string;
  readonly createdAt: number;
  readonly environmentId: string;
  readonly configCount: number;
  readonly masterSeed: number;
}
