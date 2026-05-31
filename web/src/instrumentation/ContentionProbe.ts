/**
 * CPU contention + thermal-drift probe (Phase 10.3 + 10.4).
 *
 * Runs a fixed-shape synthetic workload a handful of times and reports:
 *
 *   1. **Coefficient of variation (CV)** — stddev / mean across the
 *      samples. A high CV means the CPU is not behaving like a steady-
 *      state measurement device; background load, kernel scheduler
 *      noise, or hyperthreading contention will all surface as jitter
 *      that real benchmark timings would inherit.
 *   2. **Thermal trend** — least-squares slope of each probe's mean
 *      duration across the session's history, in milliseconds per
 *      probe call. A positive slope means the workload is getting
 *      slower over time, consistent with thermal throttling.
 *
 * `probe()` appends to the internal history so every subsequent call
 * contributes a data point to `thermalTrend`. Call it once at session
 * start to populate the fingerprint, and again before every config to
 * annotate each result with live probe state.
 */

export interface ContentionClock {
  now(): number;
}

export interface ContentionProbeOptions {
  /** CV (stddev / mean) above which the host is flagged as contended. */
  readonly threshold?: number;
  /** Number of workload samples per probe(). */
  readonly samples?: number;
  /** Size of the arithmetic workload executed per sample. */
  readonly workloadOps?: number;
  /** Swappable clock — defaults to `performance`. */
  readonly clock?: ContentionClock;
  /** Swappable workload — defaults to a tight integer-add loop. */
  readonly workload?: () => void;
}

export interface ContentionReading {
  /** Coefficient of variation: stddev / mean of workload durations. */
  readonly cv: number;
  /** True when `cv` exceeds `threshold`. */
  readonly contended: boolean;
  /** Mean workload duration in milliseconds. */
  readonly meanMs: number;
  /** Number of samples the reading is derived from. */
  readonly samples: number;
  /**
   * Least-squares slope of previous probes' mean durations (ms per
   * call). `null` before the second probe invocation.
   */
  readonly thermalTrend: number | null;
}

const DEFAULT_THRESHOLD = 0.1;
const DEFAULT_SAMPLES = 10;
const DEFAULT_WORKLOAD_OPS = 1_000_000;

export class ContentionProbe {
  private readonly threshold: number;
  private readonly samples: number;
  private readonly clock: ContentionClock;
  private readonly workload: () => void;
  private readonly history: number[] = [];

  constructor(options: ContentionProbeOptions = {}) {
    this.threshold = options.threshold ?? DEFAULT_THRESHOLD;
    this.samples = options.samples ?? DEFAULT_SAMPLES;
    this.clock = options.clock ?? performance;
    this.workload =
      options.workload ?? defaultWorkload(options.workloadOps ?? DEFAULT_WORKLOAD_OPS);
  }

  probe(): ContentionReading {
    const deltas = this.sampleWorkload();
    const meanMs = mean(deltas);
    const cv = meanMs === 0 ? 0 : stddev(deltas, meanMs) / meanMs;
    this.history.push(meanMs);
    return {
      cv,
      contended: cv > this.threshold,
      meanMs,
      samples: deltas.length,
      thermalTrend: this.computeThermalTrend(),
    };
  }

  reset(): void {
    this.history.length = 0;
  }

  private computeThermalTrend(): number | null {
    const n = this.history.length;
    if (n < 2) return null;
    let sumX = 0;
    let sumY = 0;
    let sumXy = 0;
    let sumXx = 0;
    for (let i = 0; i < n; i++) {
      const y = this.history[i]!;
      sumX += i;
      sumY += y;
      sumXy += i * y;
      sumXx += i * i;
    }
    const denom = n * sumXx - sumX * sumX;
    if (denom === 0) return 0;
    return (n * sumXy - sumX * sumY) / denom;
  }

  private sampleWorkload(): number[] {
    const deltas: number[] = [];
    for (let i = 0; i < this.samples; i++) {
      const t0 = this.clock.now();
      this.workload();
      const t1 = this.clock.now();
      deltas.push(t1 - t0);
    }
    return deltas;
  }
}

function defaultWorkload(ops: number): () => void {
  return () => {
    let acc = 0;
    for (let i = 0; i < ops; i++) {
      acc = (acc + i) | 0;
    }
    // Write to a module-external sink to prevent JIT dead-code elimination
    // of the loop body. Reading the value is not required — the write
    // alone is enough to block the optimiser.
    (globalThis as { __wasmVaultContentionSink?: number }).__wasmVaultContentionSink = acc;
  };
}

function mean(xs: readonly number[]): number {
  let s = 0;
  for (const x of xs) s += x;
  return xs.length === 0 ? 0 : s / xs.length;
}

function stddev(xs: readonly number[], m: number): number {
  if (xs.length < 2) return 0;
  let s = 0;
  for (const x of xs) s += (x - m) * (x - m);
  return Math.sqrt(s / xs.length);
}
