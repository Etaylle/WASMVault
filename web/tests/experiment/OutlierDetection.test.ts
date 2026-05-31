import { describe, expect, it } from 'vitest';

import { flagIqrOutliers } from '../../src/experiment/OutlierDetection';

describe('flagIqrOutliers', () => {
  it('flags a far-outlying value at the tail', () => {
    const flags = flagIqrOutliers([1, 2, 3, 4, 5, 6, 7, 8, 9, 100]);
    // Only the 100 should exceed the Tukey upper fence.
    expect(flags).toEqual([false, false, false, false, false, false, false, false, false, true]);
  });

  it('flags a far-outlying value at the head', () => {
    const flags = flagIqrOutliers([-100, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(flags[0]).toBe(true);
    for (let i = 1; i < flags.length; i++) expect(flags[i]).toBe(false);
  });

  it('flags nothing when samples are uniform', () => {
    const flags = flagIqrOutliers([5, 5, 5, 5, 5, 5]);
    expect(flags.every((f) => !f)).toBe(true);
  });

  it('flags nothing when samples are tightly clustered', () => {
    const flags = flagIqrOutliers([10, 10.1, 10.2, 10.15, 10.05, 10.08, 10.12]);
    expect(flags.every((f) => !f)).toBe(true);
  });

  it('degrades gracefully for n < 4 — no flags', () => {
    expect(flagIqrOutliers([])).toEqual([]);
    expect(flagIqrOutliers([1])).toEqual([false]);
    expect(flagIqrOutliers([1, 2])).toEqual([false, false]);
    expect(flagIqrOutliers([1, 2, 100])).toEqual([false, false, false]);
  });

  it('preserves input order in the returned flags', () => {
    // 100 is at index 2, not at the end — flag[2] should be true.
    const flags = flagIqrOutliers([1, 2, 100, 3, 4, 5, 6, 7, 8, 9]);
    expect(flags[2]).toBe(true);
    expect(flags.filter((f) => f)).toHaveLength(1);
  });
});
