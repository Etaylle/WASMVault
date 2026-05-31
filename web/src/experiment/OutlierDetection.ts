import { percentile } from './Statistics';

/**
 * Tukey IQR outlier test. Returns a boolean mask of the same length as
 * `samples` where `true` means the value is outside `[Q1 - 1.5·IQR, Q3 + 1.5·IQR]`.
 * Flags only — never removes. Spec: CLAUDE.md §Statistical aggregation.
 *
 * Fewer than 4 samples can't produce a meaningful IQR; all flags are `false`.
 */
export function flagIqrOutliers(samples: readonly number[]): boolean[] {
  if (samples.length < 4) {
    return samples.map(() => false);
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const q1 = percentile(sorted, 0.25);
  const q3 = percentile(sorted, 0.75);
  const iqr = q3 - q1;
  const lowerFence = q1 - 1.5 * iqr;
  const upperFence = q3 + 1.5 * iqr;
  return samples.map((v) => v < lowerFence || v > upperFence);
}
