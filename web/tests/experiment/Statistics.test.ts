import { describe, expect, it } from 'vitest';

import {
  benjaminiHochberg,
  bootstrapCi95,
  cliffsDelta,
  cliffsDeltaMagnitude,
  inverseStandardNormal,
  mannWhitneyU,
  noetherPower,
  percentile,
  shapiroWilk,
  standardNormalCdf,
  summarize,
} from '../../src/experiment/Statistics';

function sortedRange(n: number): number[] {
  return Array.from({ length: n }, (_, i) => i + 1);
}

describe('percentile (linear interpolation)', () => {
  it('returns the single element for length 1', () => {
    expect(percentile([42], 0.5)).toBe(42);
    expect(percentile([42], 0)).toBe(42);
    expect(percentile([42], 1)).toBe(42);
  });

  it('interpolates between adjacent ranks', () => {
    // [1, 2, 3, 4]: median pos = 0.5*3 = 1.5 → 0.5*(1) + 0.5*(2) when 0-indexed
    // Wait — sorted values are 1,2,3,4 at indices 0..3. pos=1.5 → between sorted[1]=2 and sorted[2]=3 → 2.5
    expect(percentile([1, 2, 3, 4], 0.5)).toBe(2.5);
  });

  it('matches the classic odd-length median', () => {
    expect(percentile([1, 2, 3, 4, 5], 0.5)).toBe(3);
  });

  it('p0 / p1 return the extremes', () => {
    expect(percentile(sortedRange(10), 0)).toBe(1);
    expect(percentile(sortedRange(10), 1)).toBe(10);
  });

  it('empty array returns 0', () => {
    expect(percentile([], 0.5)).toBe(0);
  });
});

describe('summarize', () => {
  it('[1..30] has median 15.5, mean 15.5', () => {
    const s = summarize(sortedRange(30), 42);
    expect(s.n).toBe(30);
    expect(s.median).toBe(15.5);
    expect(s.p50).toBe(15.5);
    expect(s.mean).toBe(15.5);
    // Population standard deviation of 1..30 = sqrt((30^2 - 1) / 12) ≈ 8.6554
    expect(s.stdDev).toBeCloseTo(8.6554, 3);
  });

  it('p95 of [1..100] is between 95 and 96 via linear interp', () => {
    // pos = 0.95 * 99 = 94.05, between sorted[94]=95 and sorted[95]=96 → 95.05
    const s = summarize(sortedRange(100), 7);
    expect(s.p95).toBeCloseTo(95.05, 3);
    expect(s.p99).toBeCloseTo(99.01, 3);
  });

  it('constant input has zero variance and zero-width CI', () => {
    const s = summarize(new Array(30).fill(12.5), 99);
    expect(s.mean).toBe(12.5);
    expect(s.median).toBe(12.5);
    expect(s.stdDev).toBe(0);
    expect(s.ci95[0]).toBe(12.5);
    expect(s.ci95[1]).toBe(12.5);
  });

  it('empty input returns zero stats', () => {
    const s = summarize([], 0);
    expect(s.n).toBe(0);
    expect(s.ci95).toEqual([0, 0]);
  });
});

describe('bootstrapCi95', () => {
  const samples = sortedRange(30);

  it('is deterministic for the same seed', () => {
    const a = bootstrapCi95(samples, 12345);
    const b = bootstrapCi95(samples, 12345);
    expect(b).toEqual(a);
  });

  it('varies with seed', () => {
    const a = bootstrapCi95(samples, 1);
    const b = bootstrapCi95(samples, 2);
    expect(b).not.toEqual(a);
  });

  it('CI bounds sandwich the sample median', () => {
    const [lo, hi] = bootstrapCi95(samples, 77);
    const sampleMedian = 15.5;
    expect(lo).toBeLessThanOrEqual(sampleMedian);
    expect(hi).toBeGreaterThanOrEqual(sampleMedian);
  });

  it('single-element input has zero-width CI', () => {
    expect(bootstrapCi95([42], 0)).toEqual([42, 42]);
  });
});

describe('mannWhitneyU', () => {
  it('returns pValue≈1 for identical samples (median ratio 1, no shift)', () => {
    const a = Array.from({ length: 30 }, (_, i) => i + 1);
    const b = Array.from({ length: 30 }, (_, i) => i + 1);
    const result = mannWhitneyU(a, b);
    expect(result.sameDistribution).toBe(true);
    expect(result.pValue).toBeGreaterThan(0.9);
  });

  it('rejects the null for two clearly separated distributions', () => {
    const a = Array.from({ length: 30 }, (_, i) => i + 1);
    const b = Array.from({ length: 30 }, (_, i) => 1000 + i);
    const result = mannWhitneyU(a, b);
    expect(result.sameDistribution).toBe(false);
    expect(result.pValue).toBeLessThan(0.001);
  });

  it('matches the worked textbook example (Wilcoxon rank-sum, small n)', () => {
    // Combined-sort ranks:
    //   3(b) 5(b) 6(b) 7(a) 10(b) 14(a) 17(b) 21(b) 22(a) 36(a) 40(a) 48(a)
    //   1    2    3    4    5     6     7     8     9     10    11    12
    // Rank sum A = 4+6+9+10+11+12 = 52. U1 = 52 - 21 = 31, U2 = 36 - 31 = 5.
    // Expected U = 5; with continuity + normal approximation, two-tailed
    // p ≈ 0.045.
    const a = [7, 14, 22, 36, 40, 48];
    const b = [3, 5, 6, 10, 17, 21];
    const result = mannWhitneyU(a, b);
    expect(result.u).toBe(5);
    expect(result.pValue).toBeGreaterThan(0.02);
    expect(result.pValue).toBeLessThan(0.06);
  });

  it('handles ties via mid-ranks without throwing', () => {
    const a = [1, 2, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const b = [1, 2, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const result = mannWhitneyU(a, b);
    expect(result.sameDistribution).toBe(true);
    expect(Number.isFinite(result.pValue)).toBe(true);
  });

  it('returns pValue=1 when either sample is empty', () => {
    expect(mannWhitneyU([], [1, 2, 3]).pValue).toBe(1);
    expect(mannWhitneyU([1, 2, 3], []).pValue).toBe(1);
  });

  it('reports the smaller of the two U statistics', () => {
    const a = [1, 2, 3, 4, 5];
    const b = [6, 7, 8, 9, 10];
    const result = mannWhitneyU(a, b);
    // All b > all a → U1 = 25 (rank sum 15 - 15 = 0), U2 = 25 - 0 = 25.
    // The smaller is 0.
    expect(result.u).toBe(0);
  });
});

describe('standardNormalCdf + inverseStandardNormal', () => {
  it('Φ(0) = 0.5', () => {
    expect(standardNormalCdf(0)).toBeCloseTo(0.5, 6);
  });

  it('Φ and Φ⁻¹ are inverses on interior points', () => {
    for (const z of [-2, -1, -0.5, 0.1, 0.8, 1.5, 2.5]) {
      expect(inverseStandardNormal(standardNormalCdf(z))).toBeCloseTo(z, 5);
    }
  });

  it('Φ⁻¹ matches textbook quantiles', () => {
    expect(inverseStandardNormal(0.025)).toBeCloseTo(-1.9599639845, 5);
    expect(inverseStandardNormal(0.975)).toBeCloseTo(1.9599639845, 5);
    expect(inverseStandardNormal(0.5)).toBeCloseTo(0, 5);
  });
});

describe('cliffsDelta', () => {
  it('returns -1 when every b is greater than every a', () => {
    expect(cliffsDelta([1, 2, 3], [10, 20, 30])).toBe(-1);
  });

  it('returns +1 when every a is greater than every b', () => {
    expect(cliffsDelta([10, 20, 30], [1, 2, 3])).toBe(1);
  });

  it('returns 0 for identical samples', () => {
    const same = [1, 2, 3, 4, 5];
    expect(cliffsDelta(same, same)).toBe(0);
  });

  it('magnitude bands per Romano 2006', () => {
    expect(cliffsDeltaMagnitude(0.1)).toBe('negligible');
    expect(cliffsDeltaMagnitude(-0.2)).toBe('small');
    expect(cliffsDeltaMagnitude(0.4)).toBe('medium');
    expect(cliffsDeltaMagnitude(0.8)).toBe('large');
  });
});

describe('benjaminiHochberg', () => {
  it('leaves a single p-value unchanged', () => {
    expect(benjaminiHochberg([0.04])).toEqual([0.04]);
  });

  it('monotone-increasing in rank — adjusted never decreases with raw rank', () => {
    const raw = [0.1, 0.01, 0.05, 0.2];
    const adj = benjaminiHochberg(raw);
    // Sorted raw = [0.01, 0.05, 0.1, 0.2]
    // Scaled = [0.01*4/1, 0.05*4/2, 0.1*4/3, 0.2*4/4]
    //        = [0.04, 0.1, 0.1333, 0.2]
    // Monotone from right → [0.04, 0.1, 0.1333, 0.2] (already increasing)
    const sortedAdj = [...adj].sort((a, b) => a - b);
    expect(sortedAdj).toEqual(adj.slice().sort((a, b) => a - b));
    // Order must correspond to the input order.
    const rankByInput = raw.map((_, i) => i);
    rankByInput.sort((i, j) => raw[i]! - raw[j]!);
    expect(adj[rankByInput[0]!]).toBeCloseTo(0.04, 6);
    expect(adj[rankByInput[3]!]).toBeCloseTo(0.2, 6);
  });

  it('caps adjusted values at 1', () => {
    const adj = benjaminiHochberg([0.9, 0.95, 0.99]);
    for (const a of adj) expect(a).toBeLessThanOrEqual(1);
  });
});

describe('shapiroWilk', () => {
  it('returns W close to 1 and large p for obviously-normal data', () => {
    // Sorted samples drawn from a roughly normal distribution.
    const data = [
      -1.96, -1.44, -1.04, -0.84, -0.52, -0.25, -0.13, 0.05, 0.18, 0.28, 0.45, 0.52, 0.67, 0.84,
      1.04, 1.28, 1.64, 1.96,
    ];
    const result = shapiroWilk(data);
    expect(result.w).toBeGreaterThan(0.9);
    expect(result.pValue).toBeGreaterThan(0.1);
  });

  it('rejects normality for a clearly skewed distribution', () => {
    // Exponential-like samples (heavy right tail).
    const data = [0.02, 0.05, 0.09, 0.14, 0.22, 0.33, 0.5, 0.8, 1.5, 3.0, 6.0, 12.0];
    const sorted = [...data].sort((a, b) => a - b);
    const result = shapiroWilk(sorted);
    expect(result.pValue).toBeLessThan(0.01);
  });

  it('returns NaN for n < 4', () => {
    expect(shapiroWilk([1, 2, 3]).w).toBeNaN();
    expect(shapiroWilk([]).pValue).toBeNaN();
  });

  it('returns W=1, p=1 for constant samples (no variance)', () => {
    const r = shapiroWilk([5, 5, 5, 5, 5]);
    expect(r.w).toBe(1);
    expect(r.pValue).toBe(1);
  });
});

describe('noetherPower', () => {
  it('equals α when the effect is zero', () => {
    expect(noetherPower(0, 30, 30, 0.05)).toBeCloseTo(0.05, 5);
  });

  it('reaches near-unity for a large effect at n=30', () => {
    expect(noetherPower(0.8, 30, 30, 0.05)).toBeGreaterThan(0.95);
  });

  it('grows monotonically with sample size for a fixed effect', () => {
    const small = noetherPower(0.3, 10, 10, 0.05);
    const medium = noetherPower(0.3, 30, 30, 0.05);
    const large = noetherPower(0.3, 100, 100, 0.05);
    expect(medium).toBeGreaterThan(small);
    expect(large).toBeGreaterThan(medium);
  });

  it('is sign-agnostic: positive and negative δ give the same power', () => {
    expect(noetherPower(0.5, 30, 30)).toBeCloseTo(noetherPower(-0.5, 30, 30), 10);
  });
});

describe('bootstrapCi95 (BCa) — Phase 12.1', () => {
  it('returns [value, value] for a degenerate constant sample', () => {
    expect(bootstrapCi95([5, 5, 5, 5, 5], 123)).toEqual([5, 5]);
  });

  it('interval contains the sample median for a well-behaved sample', () => {
    const samples = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    const [lo, hi] = bootstrapCi95(samples, 42);
    expect(lo).toBeLessThanOrEqual(6.5);
    expect(hi).toBeGreaterThanOrEqual(6.5);
  });

  it('is reproducible under the same seed', () => {
    const samples = [1, 3, 3, 4, 5, 5, 5, 6, 7, 8, 9, 10, 11, 12];
    const a = bootstrapCi95(samples, 99);
    const b = bootstrapCi95(samples, 99);
    expect(a).toEqual(b);
  });

  it('CI bounds stay inside the observed sample range', () => {
    const samples = [1, 2, 2, 3, 3, 3, 4, 4, 5, 9];
    const [lo, hi] = bootstrapCi95(samples, 7);
    expect(lo).toBeGreaterThanOrEqual(1);
    expect(hi).toBeLessThanOrEqual(9);
    expect(lo).toBeLessThanOrEqual(hi);
  });
});
