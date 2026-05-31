/**
 * Gaussian kernel density estimate with Silverman's rule-of-thumb
 * bandwidth. Used by the Phase-12 per-config plot to visualise the
 * shape of the 30 (or 100) raw compute timings.
 *
 * The KDE is sampled on a uniform grid over `[min, max]` with a
 * configurable number of points, so the output plugs straight into
 * a Recharts `LineChart` without needing a continuous-function
 * renderer.
 */

export interface KdePoint {
  readonly x: number;
  readonly y: number;
}

export interface KdeOptions {
  /** Number of evaluation points along the x axis. Default 128. */
  readonly points?: number;
  /** Lower bound — defaults to `min(samples)`. */
  readonly min?: number;
  /** Upper bound — defaults to `max(samples)`. */
  readonly max?: number;
  /** Overrides Silverman's rule if provided. Must be positive. */
  readonly bandwidth?: number;
}

export function gaussianKde(samples: readonly number[], opts: KdeOptions = {}): KdePoint[] {
  const n = samples.length;
  if (n === 0) return [];
  const points = opts.points ?? 128;
  let lo = opts.min;
  let hi = opts.max;
  if (lo === undefined || hi === undefined) {
    let mn = samples[0]!;
    let mx = samples[0]!;
    for (const v of samples) {
      if (v < mn) mn = v;
      if (v > mx) mx = v;
    }
    lo ??= mn;
    hi ??= mx;
  }
  if (hi <= lo) hi = lo + 1;
  const h = opts.bandwidth ?? silvermanBandwidth(samples);
  const out: KdePoint[] = new Array(points);
  for (let i = 0; i < points; i++) {
    const x = lo + ((hi - lo) * i) / (points - 1);
    let sum = 0;
    for (const s of samples) {
      const z = (x - s) / h;
      sum += Math.exp(-0.5 * z * z);
    }
    // Gaussian kernel scale: 1 / (h · n · sqrt(2π))
    out[i] = { x, y: sum / (h * n * Math.sqrt(2 * Math.PI)) };
  }
  return out;
}

/**
 * Silverman's rule-of-thumb bandwidth for a Gaussian reference.
 * `h = 1.06 · σ̂ · n^(-1/5)` with σ̂ replaced by the robust
 * `min(σ, IQR/1.34)` when the sample has visible outliers.
 */
export function silvermanBandwidth(samples: readonly number[]): number {
  const n = samples.length;
  if (n < 2) return 1;
  let mean = 0;
  for (const v of samples) mean += v;
  mean /= n;
  let sqSum = 0;
  for (const v of samples) sqSum += (v - mean) * (v - mean);
  const sigma = Math.sqrt(sqSum / n);
  const sortedCopy = [...samples].sort((a, b) => a - b);
  const q1 = percentile(sortedCopy, 0.25);
  const q3 = percentile(sortedCopy, 0.75);
  const iqr = q3 - q1;
  const a = iqr > 0 ? Math.min(sigma, iqr / 1.34) : sigma;
  const h = 1.06 * a * Math.pow(n, -1 / 5);
  return h > 0 ? h : 1;
}

function percentile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0]!;
  const pos = q * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo]!;
  const frac = pos - lo;
  return sorted[lo]! * (1 - frac) + sorted[hi]! * frac;
}
