import { Mulberry32 } from '../lib/prng';

export interface Stats {
  readonly n: number;
  readonly mean: number;
  readonly median: number;
  readonly stdDev: number;
  readonly p50: number;
  readonly p95: number;
  readonly p99: number;
  readonly ci95: readonly [number, number];
}

const BOOTSTRAP_RESAMPLES = 1000;

/**
 * Summarizes a vector of per-run timings. `bootstrapSeed` makes the 95 %
 * confidence interval deterministic across re-runs of the same data —
 * typically `deriveSeed(masterSeed, config.id)` from `TestMatrix`.
 */
export function summarize(samples: readonly number[], bootstrapSeed: number): Stats {
  if (samples.length === 0) {
    return { n: 0, mean: 0, median: 0, stdDev: 0, p50: 0, p95: 0, p99: 0, ci95: [0, 0] };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const n = sorted.length;
  let sum = 0;
  for (const x of sorted) sum += x;
  const mean = sum / n;
  let sqSum = 0;
  for (const x of sorted) sqSum += (x - mean) ** 2;
  const stdDev = Math.sqrt(sqSum / n); // population std dev
  const p50 = percentile(sorted, 0.5);
  const p95 = percentile(sorted, 0.95);
  const p99 = percentile(sorted, 0.99);
  const ci95 = bootstrapCi95(sorted, bootstrapSeed);
  return { n, mean, median: p50, stdDev, p50, p95, p99, ci95 };
}

/**
 * Linear-interpolated percentile matching `numpy.percentile(method='linear')`.
 * `sorted` must already be ascending; `q` is in `[0, 1]`.
 */
export function percentile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0]!;
  const pos = q * (sorted.length - 1);
  const lower = Math.floor(pos);
  const upper = Math.ceil(pos);
  if (lower === upper) return sorted[lower]!;
  const frac = pos - lower;
  return sorted[lower]! * (1 - frac) + sorted[upper]! * frac;
}

export interface MannWhitneyResult {
  /** The smaller of the two U statistics (standard report). */
  readonly u: number;
  /** Two-tailed p-value under the normal approximation with tie correction. */
  readonly pValue: number;
  /** `true` when p >= alpha — "cannot reject same-distribution null". */
  readonly sameDistribution: boolean;
  readonly n1: number;
  readonly n2: number;
}

/**
 * Mann-Whitney U test (a.k.a. Wilcoxon rank-sum) for two independent
 * samples. Returns the smaller U, a two-tailed p-value via normal
 * approximation with continuity + tie correction, and a convenience
 * `sameDistribution` flag (p >= `alpha`, default 0.05).
 *
 * Non-parametric, so this is the right test for replay-mode
 * reproducibility where timing distributions are rarely normal. The
 * normal approximation is accurate for n₁, n₂ ≥ 8; below that the
 * p-value is still reported but should be read as indicative.
 */
export function mannWhitneyU(
  a: readonly number[],
  b: readonly number[],
  alpha: number = 0.05,
): MannWhitneyResult {
  const n1 = a.length;
  const n2 = b.length;
  if (n1 === 0 || n2 === 0) {
    return { u: 0, pValue: 1, sameDistribution: true, n1, n2 };
  }
  const combined: { value: number; group: 0 | 1 }[] = [];
  for (const v of a) combined.push({ value: v, group: 0 });
  for (const v of b) combined.push({ value: v, group: 1 });
  combined.sort((x, y) => x.value - y.value);

  // Assign average (mid-) ranks to ties, and collect tie group sizes for the
  // variance correction term.
  let i = 0;
  let rankSumA = 0;
  const tieGroups: number[] = [];
  while (i < combined.length) {
    let j = i + 1;
    while (j < combined.length && combined[j]!.value === combined[i]!.value) j++;
    const avg = (i + j + 1) / 2; // ranks are 1-based; avg of [i+1, j]
    const size = j - i;
    if (size > 1) tieGroups.push(size);
    for (let k = i; k < j; k++) {
      if (combined[k]!.group === 0) rankSumA += avg;
    }
    i = j;
  }

  const u1 = rankSumA - (n1 * (n1 + 1)) / 2;
  const u2 = n1 * n2 - u1;
  const u = Math.min(u1, u2);

  const mu = (n1 * n2) / 2;
  const N = n1 + n2;
  let tieCorrection = 0;
  for (const t of tieGroups) tieCorrection += t * t * t - t;
  const variance = ((n1 * n2) / (12 * N * (N - 1))) * (N * N * N - N - tieCorrection);
  const sigma = Math.sqrt(Math.max(variance, 0));
  if (sigma === 0) {
    return { u, pValue: 1, sameDistribution: true, n1, n2 };
  }
  // Continuity correction: shift |z| toward zero by 0.5.
  const z = Math.max(0, (Math.abs(u - mu) - 0.5) / sigma);
  const pValue = 2 * standardNormalSurvival(z);
  return {
    u,
    pValue,
    sameDistribution: pValue >= alpha,
    n1,
    n2,
  };
}

/**
 * Upper-tail of the standard normal (1 − Φ(z)) via the
 * Abramowitz & Stegun 7.1.26 approximation of erf.
 * Good to ~1.5e-7 absolute error — ample for reproducibility gating.
 */
function standardNormalSurvival(z: number): number {
  if (z < 0) return 1 - standardNormalSurvival(-z);
  const erfc = approxErfc(z / Math.SQRT2);
  return erfc / 2;
}

function approxErfc(x: number): number {
  // Abramowitz & Stegun 7.1.26 — positive x only.
  const t = 1 / (1 + 0.3275911 * x);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-x * x);
  return 1 - y;
}

/**
 * 95 % confidence interval for the sample median via a bias-corrected and
 * accelerated (BCa) non-parametric bootstrap with 1000 resamples
 * (Efron & Tibshirani 1993). Adjusts the percentile endpoints by a bias
 * term `z₀` and an acceleration term `a` derived from the jackknife, so
 * the interval covers asymmetry in the sampling distribution correctly —
 * the straight percentile method under-covers on skewed distributions,
 * which timing data always are. Reproducible under a fixed `seed`.
 */
export function bootstrapCi95(sorted: readonly number[], seed: number): readonly [number, number] {
  const n = sorted.length;
  if (n === 0) return [0, 0];
  if (n === 1) return [sorted[0]!, sorted[0]!];

  const theta = percentile(sorted, 0.5);
  const rng = new Mulberry32(seed);

  const bootMedians: number[] = new Array(BOOTSTRAP_RESAMPLES);
  const resample: number[] = new Array(n);
  for (let r = 0; r < BOOTSTRAP_RESAMPLES; r++) {
    for (let i = 0; i < n; i++) {
      resample[i] = sorted[rng.nextInt(n)]!;
    }
    resample.sort((a, b) => a - b);
    bootMedians[r] = percentile(resample, 0.5);
  }

  // Bias term: proportion of bootstrap replicates strictly less than the
  // original estimator, mapped through the standard-normal quantile. When
  // the proportion is 0 or 1 (e.g. all samples identical), clamp so z0
  // stays finite.
  let below = 0;
  for (const m of bootMedians) if (m < theta) below++;
  const prop = below / BOOTSTRAP_RESAMPLES;
  const z0 = inverseStandardNormal(clamp(prop, 1e-6, 1 - 1e-6));

  // Acceleration via jackknife. `a` is ~(1/6) × standardized third central
  // moment of the jackknife distribution. Robust against zero variance by
  // falling back to 0 when the jackknife estimates are degenerate.
  const jackMedians: number[] = new Array(n);
  const leaveOneOut: number[] = new Array(n - 1);
  for (let i = 0; i < n; i++) {
    for (let j = 0, k = 0; j < n; j++) {
      if (j === i) continue;
      leaveOneOut[k++] = sorted[j]!;
    }
    jackMedians[i] = percentile(leaveOneOut, 0.5);
  }
  let jackSum = 0;
  for (const m of jackMedians) jackSum += m;
  const jackMean = jackSum / n;
  let num = 0;
  let den = 0;
  for (const m of jackMedians) {
    const d = jackMean - m;
    num += d * d * d;
    den += d * d;
  }
  const a = den > 0 ? num / (6 * Math.pow(den, 1.5)) : 0;

  // Adjusted percentiles from the BCa quantile equation.
  const Z025 = -1.959963984540054; // Φ⁻¹(0.025)
  const Z975 = 1.959963984540054; // Φ⁻¹(0.975)
  const alphaLo = standardNormalCdf(z0 + (z0 + Z025) / (1 - a * (z0 + Z025)));
  const alphaHi = standardNormalCdf(z0 + (z0 + Z975) / (1 - a * (z0 + Z975)));

  bootMedians.sort((x, y) => x - y);
  return [
    percentile(bootMedians, clamp(alphaLo, 0, 1)),
    percentile(bootMedians, clamp(alphaHi, 0, 1)),
  ];
}

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

/**
 * Cliff's δ — non-parametric effect size for two independent samples.
 * Returns a value in [-1, 1]: δ > 0 means group `a` tends to be larger
 * than group `b`; δ = 0 means perfect overlap. Romano 2006 magnitude
 * bands: |δ| < 0.147 negligible, < 0.33 small, < 0.474 medium, else
 * large.
 */
export function cliffsDelta(a: readonly number[], b: readonly number[]): number {
  const n1 = a.length;
  const n2 = b.length;
  if (n1 === 0 || n2 === 0) return 0;
  let greater = 0;
  let less = 0;
  for (const x of a) {
    for (const y of b) {
      if (x > y) greater++;
      else if (x < y) less++;
    }
  }
  return (greater - less) / (n1 * n2);
}

export type CliffsDeltaMagnitude = 'negligible' | 'small' | 'medium' | 'large';

export function cliffsDeltaMagnitude(delta: number): CliffsDeltaMagnitude {
  const abs = Math.abs(delta);
  if (abs < 0.147) return 'negligible';
  if (abs < 0.33) return 'small';
  if (abs < 0.474) return 'medium';
  return 'large';
}

/**
 * Benjamini-Hochberg FDR step-up adjustment for a family of p-values.
 * Returns the same-length array of BH-adjusted p-values, each capped
 * at 1. α defaults to 0.05 per Phase 12 decision.
 *
 * Adjusted p = min_{j ≥ i} p_(j) · k / j  (sorted ascending, then
 * monotone-clipped so adjusted values never decrease).
 */
export function benjaminiHochberg(pValues: readonly number[]): number[] {
  const k = pValues.length;
  if (k === 0) return [];
  const order = pValues.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p);
  const adj = new Array<number>(k);
  // Walk from largest p downward, maintaining the running minimum of
  // p_(j) · k / j so the sequence is monotone non-decreasing in rank.
  let runningMin = Infinity;
  for (let r = k - 1; r >= 0; r--) {
    const rank1 = r + 1;
    const scaled = Math.min(1, order[r]!.p * (k / rank1));
    runningMin = Math.min(runningMin, scaled);
    adj[order[r]!.i] = runningMin;
  }
  return adj;
}

/**
 * Shapiro-Wilk normality test via Royston 1992. Returns the W statistic
 * (0 to 1 — closer to 1 = more normal) and a two-tailed p-value. Valid
 * for `n ≥ 4`; returns `NaN` otherwise.
 *
 * We use Royston's polynomial approximations both for the edge
 * coefficients and for the (log-transformed) p-value distribution, so
 * no lookup tables live in the repo.
 */
export interface ShapiroWilkResult {
  readonly w: number;
  readonly pValue: number;
}

export function shapiroWilk(sortedAscending: readonly number[]): ShapiroWilkResult {
  const n = sortedAscending.length;
  if (n < 4) return { w: NaN, pValue: NaN };

  const m: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    m[i] = inverseStandardNormal((i + 1 - 3 / 8) / (n + 1 / 4));
  }
  let mSqSum = 0;
  for (const v of m) mSqSum += v * v;
  const mNorm = Math.sqrt(mSqSum);
  const c: number[] = m.map((v) => v / mNorm);

  const u = 1 / Math.sqrt(n);
  const cN = c[n - 1]!;
  const cN1 = c[n - 2]!;
  const aN = polyHorner(u, [cN, 0.221157, -0.147981, -2.07119, 4.434685, -2.706056]);
  const aN1 =
    n >= 6 ? polyHorner(u, [cN1, 0.042981, -0.293762, -1.75246, 5.682633, -3.582633]) : cN1;

  const eps =
    (mSqSum - 2 * m[n - 1]! * m[n - 1]! - 2 * m[n - 2]! * m[n - 2]!) /
    (1 - 2 * aN * aN - 2 * aN1 * aN1);
  const sqrtEps = Math.sqrt(eps);

  const a: number[] = new Array(n);
  a[0] = -aN;
  a[n - 1] = aN;
  a[1] = -aN1;
  a[n - 2] = aN1;
  for (let i = 2; i < n - 2; i++) a[i] = m[i]! / sqrtEps;

  let mean = 0;
  for (const x of sortedAscending) mean += x;
  mean /= n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += a[i]! * sortedAscending[i]!;
    den += (sortedAscending[i]! - mean) * (sortedAscending[i]! - mean);
  }
  num = num * num;
  const w = den > 0 ? Math.min(1, num / den) : 1;
  if (w >= 1 || den === 0) return { w: 1, pValue: 1 };

  const lnN = Math.log(n);
  let y: number;
  let mu: number;
  let sigma: number;
  if (n <= 11) {
    const gamma = 0.459 * n - 2.273;
    y = -Math.log(gamma - Math.log(1 - w));
    mu = polyHorner(n, [0.544, -0.39978, 0.025054, -0.0006714]);
    sigma = Math.exp(polyHorner(n, [1.3822, -0.77857, 0.062767, -0.0020322]));
  } else {
    y = Math.log(1 - w);
    mu = polyHorner(lnN, [-1.5861, -0.31082, -0.083751, 0.0038915]);
    sigma = Math.exp(polyHorner(lnN, [-0.4803, -0.082676, 0.0030302]));
  }

  const z = (y - mu) / sigma;
  const pValue = 1 - standardNormalCdf(z);
  return { w, pValue: clamp(pValue, 0, 1) };
}

function polyHorner(x: number, coeffs: readonly number[]): number {
  let acc = 0;
  for (let i = coeffs.length - 1; i >= 0; i--) acc = acc * x + coeffs[i]!;
  return acc;
}

/**
 * Non-parametric power for the Mann-Whitney U test at two-sided
 * significance α (default 0.05), given an observed effect size
 * expressed as Cliff's δ (equivalent to 2p − 1 in Noether's original
 * formulation). Noether 1987 normal-approximation formula.
 */
export function noetherPower(
  cliffsDelta: number,
  n1: number,
  n2: number,
  alpha: number = 0.05,
): number {
  const N = n1 + n2;
  if (N === 0) return 0;
  const c = n1 / N;
  const effect = cliffsDelta / 2; // = p - 0.5 where p = P(X₁ < X₂)
  const term = 12 * effect * effect * c * (1 - c) * N;
  const zAlpha = inverseStandardNormal(1 - alpha / 2);
  const m = Math.sqrt(Math.max(term, 0));
  const power = standardNormalCdf(m - zAlpha) + standardNormalCdf(-m - zAlpha);
  return clamp(power, 0, 1);
}

/**
 * Standard-normal CDF — Φ(z). Wrapper over the module's upper-tail
 * helper so downstream statistics (BCa, Mann-Whitney, Noether power)
 * have one named entry point.
 */
export function standardNormalCdf(z: number): number {
  return 1 - standardNormalSurvival(z);
}

/**
 * Inverse standard-normal CDF — Φ⁻¹(p). Acklam's 2003 approximation,
 * accurate to ~1.15 × 10⁻⁹ absolute. Domain: `p ∈ (0, 1)`; callers must
 * clamp away from the exact endpoints.
 */
export function inverseStandardNormal(p: number): number {
  const pLow = 0.02425;
  const pHigh = 1 - pLow;
  const a0 = -3.969683028665376e1;
  const a1 = 2.209460984245205e2;
  const a2 = -2.759285104469687e2;
  const a3 = 1.38357751867269e2;
  const a4 = -3.066479806614716e1;
  const a5 = 2.506628277459239;
  const b1 = -5.447609879822406e1;
  const b2 = 1.615858368580409e2;
  const b3 = -1.556989798598866e2;
  const b4 = 6.680131188771972e1;
  const b5 = -1.328068155288572e1;
  const c0 = -7.784894002430293e-3;
  const c1 = -3.223964580411365e-1;
  const c2 = -2.400758277161838;
  const c3 = -2.549732539343734;
  const c4 = 4.374664141464968;
  const c5 = 2.938163982698783;
  const d1 = 7.784695709041462e-3;
  const d2 = 3.224671290700398e-1;
  const d3 = 2.445134137142996;
  const d4 = 3.754408661907416;

  if (p < pLow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (
      (((((c0 * q + c1) * q + c2) * q + c3) * q + c4) * q + c5) /
      ((((d1 * q + d2) * q + d3) * q + d4) * q + 1)
    );
  }
  if (p <= pHigh) {
    const q = p - 0.5;
    const r = q * q;
    return (
      ((((((a0 * r + a1) * r + a2) * r + a3) * r + a4) * r + a5) * q) /
      (((((b1 * r + b2) * r + b3) * r + b4) * r + b5) * r + 1)
    );
  }
  const q = Math.sqrt(-2 * Math.log(1 - p));
  return (
    -(((((c0 * q + c1) * q + c2) * q + c3) * q + c4) * q + c5) /
    ((((d1 * q + d2) * q + d3) * q + d4) * q + 1)
  );
}
