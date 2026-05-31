import { describe, expect, it } from 'vitest';

import { gaussianKde, silvermanBandwidth } from '../../src/lib/kde';

describe('silvermanBandwidth', () => {
  it('returns a positive value for varied samples', () => {
    expect(silvermanBandwidth([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toBeGreaterThan(0);
  });

  it('returns 1 for n < 2 (degenerate, avoids zero-width KDE)', () => {
    expect(silvermanBandwidth([])).toBe(1);
    expect(silvermanBandwidth([42])).toBe(1);
  });

  it('uses IQR/1.34 when outliers inflate σ', () => {
    const normalish = [1, 2, 2, 3, 3, 4, 5];
    const withOutlier = [...normalish, 100];
    const hNormal = silvermanBandwidth(normalish);
    const hOutlier = silvermanBandwidth(withOutlier);
    // The outlier inflates σ dramatically but IQR barely moves — so the
    // robust bandwidth should not explode.
    expect(hOutlier).toBeLessThan(hNormal * 3);
  });
});

describe('gaussianKde', () => {
  it('returns the requested number of points', () => {
    const kde = gaussianKde([1, 2, 3, 4, 5], { points: 64 });
    expect(kde.length).toBe(64);
  });

  it('places the KDE peak near the sample mean for a unimodal symmetric input', () => {
    const samples = [0.9, 1.0, 1.0, 1.0, 1.0, 1.0, 1.1];
    const kde = gaussianKde(samples, { points: 128 });
    const peak = kde.reduce((best, p) => (p.y > best.y ? p : best));
    expect(peak.x).toBeGreaterThan(0.9);
    expect(peak.x).toBeLessThan(1.1);
  });

  it('handles single-sample input without crashing', () => {
    const kde = gaussianKde([42], { points: 16 });
    expect(kde).toHaveLength(16);
    for (const p of kde) expect(Number.isFinite(p.y)).toBe(true);
  });
});
