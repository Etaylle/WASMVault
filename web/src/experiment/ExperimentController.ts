import { ContentionProbe, type ContentionReading } from '../instrumentation/ContentionProbe';

import type {
  MeasurementRecord,
  ProgressEvent,
  RunnerFactory,
  RunStatus,
  WorkerAdaptiveStopping,
  WorkerResult,
} from './BenchmarkRunner';
import { flagIqrOutliers } from './OutlierDetection';
import {
  benjaminiHochberg,
  cliffsDelta,
  cliffsDeltaMagnitude,
  mannWhitneyU,
  noetherPower,
  shapiroWilk,
  summarize,
  type CliffsDeltaMagnitude,
  type MannWhitneyResult,
  type ShapiroWilkResult,
  type Stats,
} from './Statistics';
import type { Category, TestConfig } from './TestMatrix';

export type ControllerProgressEvent =
  | {
      readonly kind: 'config-start';
      readonly configId: string;
      readonly index: number;
      readonly total: number;
    }
  | ({ readonly kind: 'phase' } & ProgressEvent)
  | { readonly kind: 'config-done'; readonly configId: string; readonly status: RunStatus };

export interface ExperimentRunOptions {
  readonly onProgress?: (event: ControllerProgressEvent) => void;
  /** Abort the matrix between configs. The current config finishes first. */
  readonly cancelSignal?: AbortSignal;
  /**
   * Optional override for the CPU-contention probe (Phase 10.3/10.4).
   * Tests pass a stubbed probe; production defaults to a real one.
   */
  readonly contentionProbe?: ContentionProbe;
  /**
   * Phase 14.4 — forwarded to the worker so each config's measurement
   * loop extends adaptively until the CI width criterion is met.
   */
  readonly adaptiveStopping?: WorkerAdaptiveStopping;
}

export type ParityStatus = 'ok' | 'invalid' | 'unpaired' | 'skipped';

export interface ConfigStats {
  readonly compute: Stats;
  readonly transferIn: Stats;
  readonly transferOut: Stats;
  /**
   * Phase 16 — per-iteration peak JS-heap size aggregated via the same
   * `summarize(...)` pipeline as compute. `null` when the host lacks
   * `performance.memory` for every iteration of this config.
   */
  readonly peakHeapBytes: Stats | null;
  /**
   * Phase 16 — per-iteration total Wasm linear-memory size at the end
   * of `transferOut`. `null` for JS-side configurations, and when the
   * Wasm probe was not supplied.
   */
  readonly wasmMemoryBytes: Stats | null;
}

export interface ConfigResult {
  readonly config: TestConfig;
  readonly stats: ConfigStats;
  /** Raw per-iteration timings + heap readings. Length = stats.compute.n. */
  readonly measurements: readonly MeasurementRecord[];
  /** Per-measurement IQR outlier flags, aligned with the compute timings. */
  readonly outlierFlags: readonly boolean[];
  readonly outputHash: string;
  readonly outputBytes: Uint8Array;
  readonly parityStatus: ParityStatus;
  readonly status: RunStatus;
  /** True if the contention probe fired above the CV threshold for this config. */
  readonly contended: boolean;
  /**
   * Least-squares slope of the contention probe's workload means across
   * the session, in ms per probe call. `null` before the second probe.
   */
  readonly thermalTrend: number | null;
  /**
   * Shapiro-Wilk test on the config's compute-timings distribution
   * (Phase 12.4). `null` when the sample is too small to evaluate.
   */
  readonly normality: ShapiroWilkResult | null;
  readonly error?: string;
}

/**
 * A per-parity-group JS-vs-Wasm comparison produced at the end of a
 * run (Phase 12 group analysis). One row per (category, algorithm,
 * size, variant) tuple that has both engines recorded and finished
 * successfully.
 */
export interface GroupComparison {
  readonly category: Category;
  readonly algorithm: string;
  readonly size: number;
  readonly variant: string;
  readonly jsConfigId: string;
  readonly wasmConfigId: string;
  readonly jsMedianMs: number;
  readonly wasmMedianMs: number;
  /** Wasm median / JS median. `< 1` means Wasm is faster. */
  readonly medianRatio: number;
  readonly cliffsDelta: number;
  readonly cliffsDeltaMagnitude: CliffsDeltaMagnitude;
  readonly mannWhitney: MannWhitneyResult;
  /** Benjamini-Hochberg-adjusted p-value across all groups in the run. */
  readonly pValueAdjusted: number;
  /** Noether 1987 power at the observed effect size, α = 0.05. */
  readonly power: number;
  /**
   * Phase 16 — median JS-heap peak per engine, bytes. `null` when the
   * host lacks `performance.memory` (non-Chromium / jsdom) or the
   * config's samples were empty.
   */
  readonly jsPeakHeapMedian: number | null;
  readonly wasmPeakHeapMedian: number | null;
  /** Median total Wasm linear-memory size for the Wasm leg (null if unavailable). */
  readonly wasmLinearMemoryMedian: number | null;
  /**
   * Peak-heap ratio `wasmPeakHeapMedian / jsPeakHeapMedian`. `null`
   * when either side is unavailable.
   */
  readonly peakHeapRatio: number | null;
}

export interface ExperimentResults {
  readonly configs: ReadonlyMap<string, ConfigResult>;
  /**
   * Reading from the initial contention probe, captured before any
   * configs execute. Suitable for populating the environment
   * fingerprint's `contentionCv` / `contended` fields.
   */
  readonly initialContention: ContentionReading | null;
  /**
   * Per-parity-group JS-vs-Wasm comparisons with effect sizes,
   * Mann-Whitney U + BH-adjusted p-values, and Noether power.
   */
  readonly groupComparisons: readonly GroupComparison[];
}

/**
 * Orchestrates a full matrix of test configurations. Each config runs in its
 * own `BenchmarkRunner` (fresh worker in production, inline in tests);
 * runners are terminated immediately after their run completes. After all
 * configs finish, JS↔Wasm output parity is validated per (category, algorithm,
 * size, variant) group.
 */
export class ExperimentController {
  constructor(private readonly makeRunner: RunnerFactory) {}

  async run(
    configs: readonly TestConfig[],
    opts: ExperimentRunOptions = {},
  ): Promise<ExperimentResults> {
    const results = new Map<string, ConfigResult>();
    const onProgress = opts.onProgress;
    const probe = opts.contentionProbe ?? new ContentionProbe();
    const initialContention = configs.length > 0 ? probe.probe() : null;

    for (let i = 0; i < configs.length; i++) {
      if (opts.cancelSignal?.aborted) break;
      const config = configs[i]!;
      const reading = i === 0 ? initialContention! : probe.probe();
      onProgress?.({
        kind: 'config-start',
        configId: config.id,
        index: i,
        total: configs.length,
      });
      const runner = this.makeRunner();
      let workerResult: WorkerResult;
      try {
        const message = opts.adaptiveStopping
          ? { config, adaptiveStopping: opts.adaptiveStopping }
          : { config };
        workerResult = await runner.run(message, (event) =>
          onProgress?.({ kind: 'phase', ...event }),
        );
      } finally {
        runner.terminate();
      }
      results.set(config.id, buildResult(config, workerResult, reading));
      onProgress?.({
        kind: 'config-done',
        configId: config.id,
        status: workerResult.status,
      });
    }
    validateParity(results);
    return {
      configs: results,
      initialContention,
      groupComparisons: buildGroupComparisons(results),
    };
  }
}

function buildResult(
  config: TestConfig,
  worker: WorkerResult,
  contention: ContentionReading,
): ConfigResult {
  const computeMs = worker.runs.map((r) => r.timings.computeMs);
  const transferInMs = worker.runs.map((r) => r.timings.transferInMs);
  const transferOutMs = worker.runs.map((r) => r.timings.transferOutMs);
  const sortedCompute = [...computeMs].sort((a, b) => a - b);
  const peakHeapSamples = worker.runs
    .map((r) => r.heap.peakHeap)
    .filter((v): v is number => v !== null);
  const wasmMemorySamples = worker.runs
    .map((r) => r.heap.wasmMemoryBytes)
    .filter((v): v is number => v !== null);
  const base: ConfigResult = {
    config,
    stats: {
      compute: summarize(computeMs, config.seed),
      transferIn: summarize(transferInMs, config.seed + 1),
      transferOut: summarize(transferOutMs, config.seed + 2),
      peakHeapBytes:
        peakHeapSamples.length > 0 ? summarize(peakHeapSamples, config.seed + 3) : null,
      wasmMemoryBytes:
        wasmMemorySamples.length > 0 ? summarize(wasmMemorySamples, config.seed + 4) : null,
    },
    measurements: worker.runs,
    outlierFlags: flagIqrOutliers(computeMs),
    outputHash: worker.outputHash,
    outputBytes: worker.outputBytes,
    parityStatus: worker.status === 'ok' ? 'unpaired' : 'skipped',
    status: worker.status,
    contended: contention.contended,
    thermalTrend: contention.thermalTrend,
    normality: sortedCompute.length >= 4 ? shapiroWilk(sortedCompute) : null,
  };
  return worker.error !== undefined ? { ...base, error: worker.error } : base;
}

function buildGroupComparisons(
  results: ReadonlyMap<string, ConfigResult>,
): readonly GroupComparison[] {
  const groups = new Map<string, ConfigResult[]>();
  for (const result of results.values()) {
    if (result.status !== 'ok') continue;
    const key = groupKey(result.config);
    const g = groups.get(key);
    if (g) g.push(result);
    else groups.set(key, [result]);
  }
  const comparisons: Omit<GroupComparison, 'pValueAdjusted'>[] = [];
  for (const g of groups.values()) {
    const js = g.find((r) => r.config.engine === 'js');
    const wasm = g.find((r) => r.config.engine === 'wasm');
    if (!js || !wasm) continue;
    const jsSamples = js.measurements.map((m) => m.timings.computeMs);
    const wasmSamples = wasm.measurements.map((m) => m.timings.computeMs);
    if (jsSamples.length === 0 || wasmSamples.length === 0) continue;
    const mw = mannWhitneyU(jsSamples, wasmSamples);
    const delta = cliffsDelta(jsSamples, wasmSamples);
    const power = noetherPower(delta, jsSamples.length, wasmSamples.length);
    const jsMedian = medianOf(jsSamples);
    const wasmMedian = medianOf(wasmSamples);
    const jsPeakHeap = medianOfNonNull(js.measurements.map((m) => m.heap.peakHeap));
    const wasmPeakHeap = medianOfNonNull(wasm.measurements.map((m) => m.heap.peakHeap));
    const wasmLinear = medianOfNonNull(wasm.measurements.map((m) => m.heap.wasmMemoryBytes));
    const peakRatio =
      jsPeakHeap !== null && wasmPeakHeap !== null && jsPeakHeap > 0
        ? wasmPeakHeap / jsPeakHeap
        : null;
    comparisons.push({
      category: js.config.category,
      algorithm: js.config.algorithm,
      size: js.config.size,
      variant: js.config.variant,
      jsConfigId: js.config.id,
      wasmConfigId: wasm.config.id,
      jsMedianMs: jsMedian,
      wasmMedianMs: wasmMedian,
      medianRatio: jsMedian === 0 ? 1 : wasmMedian / jsMedian,
      cliffsDelta: delta,
      cliffsDeltaMagnitude: cliffsDeltaMagnitude(delta),
      mannWhitney: mw,
      power,
      jsPeakHeapMedian: jsPeakHeap,
      wasmPeakHeapMedian: wasmPeakHeap,
      wasmLinearMemoryMedian: wasmLinear,
      peakHeapRatio: peakRatio,
    });
  }
  const adjustedP = benjaminiHochberg(comparisons.map((c) => c.mannWhitney.pValue));
  return comparisons.map((c, i) => ({ ...c, pValueAdjusted: adjustedP[i]! }));
}

function medianOf(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  return n % 2 === 0 ? (sorted[n / 2 - 1]! + sorted[n / 2]!) / 2 : sorted[(n - 1) / 2]!;
}

/**
 * Median of a series with `null` values filtered out. Returns `null`
 * when no non-null samples remain — typical for Phase-16 memory
 * aggregates on non-Chromium browsers where `performance.memory` is
 * not exposed.
 */
function medianOfNonNull(values: readonly (number | null)[]): number | null {
  const filtered = values.filter((v): v is number => v !== null);
  if (filtered.length === 0) return null;
  return medianOf(filtered);
}

function validateParity(results: Map<string, ConfigResult>): void {
  const groups = new Map<string, ConfigResult[]>();
  for (const result of results.values()) {
    const key = groupKey(result.config);
    const group = groups.get(key);
    if (group) group.push(result);
    else groups.set(key, [result]);
  }
  for (const group of groups.values()) {
    const js = group.find((r) => r.config.engine === 'js');
    const wasm = group.find((r) => r.config.engine === 'wasm');
    if (!js || !wasm) continue;
    if (js.status !== 'ok' || wasm.status !== 'ok') {
      overrideParity(results, js.config.id, 'skipped');
      overrideParity(results, wasm.config.id, 'skipped');
      continue;
    }
    const parityOk = checkParity(js, wasm);
    const newStatus: ParityStatus = parityOk ? 'ok' : 'invalid';
    overrideParity(results, js.config.id, newStatus);
    overrideParity(results, wasm.config.id, newStatus);
  }
}

function groupKey(config: TestConfig): string {
  return `${config.category}|${config.algorithm}|${config.size}|${config.variant}`;
}

function checkParity(js: ConfigResult, wasm: ConfigResult): boolean {
  if (js.config.category === 'image') {
    return parityWithinOne(js.outputBytes, wasm.outputBytes);
  }
  if (js.config.category === 'numerical') {
    // Floating-point tolerance: naive ijk matmul on JS and on
    // wasm32-unknown-unknown (no FMA) should produce bit-identical
    // results, but any future compiler optimisation could introduce
    // rounding divergence bounded by O(n·ε·max|a|·max|b|). Use a
    // relative tolerance of 1e-10 — generous for the 1..512 size
    // range with values in [-1, 1) and accumulator width 53 bits.
    return parityFp64WithinTolerance(js.outputBytes, wasm.outputBytes, 1e-10);
  }
  // Sort / hash: exact byte-match via output hash.
  return js.outputHash === wasm.outputHash;
}

/**
 * Compare two byte-serialised `Float64Array`s under a relative
 * tolerance. Both buffers must have identical length and alignment.
 */
function parityFp64WithinTolerance(a: Uint8Array, b: Uint8Array, relTol: number): boolean {
  if (a.length !== b.length) return false;
  if (a.length % 8 !== 0) return false;
  const af = new Float64Array(a.buffer.slice(a.byteOffset, a.byteOffset + a.byteLength));
  const bf = new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  for (let i = 0; i < af.length; i++) {
    const x = af[i]!;
    const y = bf[i]!;
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      if (x !== y) return false;
      continue;
    }
    const scale = Math.max(1, Math.abs(x), Math.abs(y));
    if (Math.abs(x - y) > relTol * scale) return false;
  }
  return true;
}

function parityWithinOne(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i]! - b[i]!) > 1) return false;
  }
  return true;
}

function overrideParity(
  results: Map<string, ConfigResult>,
  id: string,
  parityStatus: ParityStatus,
): void {
  const existing = results.get(id);
  if (!existing) return;
  results.set(id, { ...existing, parityStatus });
}
