/**
 * Interpretation text for every aggregate statistic the dashboard
 * displays (Phase 14.6). The strings are deliberately thesis-citable:
 * they name the test, the threshold, and the magnitude in the form
 * the results chapter will refer to.
 */

import { cliffsDeltaMagnitude, type CliffsDeltaMagnitude } from '../experiment/Statistics';

export function interpretCliffsDelta(delta: number): string {
  const magnitude = cliffsDeltaMagnitude(delta);
  const sign =
    delta > 0 ? 'JS tended to be larger' : delta < 0 ? 'Wasm tended to be larger' : 'no direction';
  return `Cliff's δ = ${delta.toFixed(3)} (${magnitudeLabel(magnitude)} effect; ${sign}). Romano 2006 magnitude bands: |δ| < 0.147 negligible, < 0.33 small, < 0.474 medium, else large.`;
}

export function interpretAdjustedP(raw: number, adjusted: number): string {
  const reject = adjusted < 0.05;
  return `Mann-Whitney U two-tailed, raw p = ${raw.toFixed(4)}, Benjamini-Hochberg-adjusted p = ${adjusted.toFixed(4)}. ${reject ? 'Reject' : 'Cannot reject'} H₀ "same distribution" at α = 0.05 after correcting for multiple comparisons.`;
}

export function interpretMedianRatio(ratio: number): string {
  if (ratio < 1) {
    return `Wasm median is ${(1 / ratio).toFixed(2)}× faster than JS (ratio wasm/js = ${ratio.toFixed(3)}).`;
  }
  if (ratio > 1) {
    return `JS median is ${ratio.toFixed(2)}× faster than Wasm (ratio wasm/js = ${ratio.toFixed(3)}).`;
  }
  return `JS and Wasm medians are identical (ratio = 1).`;
}

export function interpretPower(power: number): string {
  let verdict: string;
  if (power < 0.5) verdict = 'underpowered — a false-negative is likely';
  else if (power < 0.8) verdict = 'marginally powered — interpret with caution';
  else if (power < 0.95) verdict = 'well-powered';
  else verdict = 'very well-powered';
  return `Noether 1987 power at the observed effect = ${power.toFixed(3)}, ${verdict}. Conventional target is ≥ 0.80.`;
}

export function interpretShapiroWilk(w: number, pValue: number): string {
  if (Number.isNaN(w) || Number.isNaN(pValue)) {
    return 'Shapiro-Wilk not computed (sample too small).';
  }
  let verdict: string;
  if (pValue > 0.1) verdict = 'distribution consistent with normal';
  else if (pValue > 0.05) verdict = 'distribution borderline — mild non-normality';
  else verdict = 'distribution clearly non-normal at α = 0.05';
  return `Shapiro-Wilk W = ${w.toFixed(3)}, p = ${pValue.toFixed(3)}: ${verdict} (Royston 1992).`;
}

export function interpretBCaCi(median: number, low: number, high: number): string {
  const relWidth = median > 0 ? (high - low) / median : 0;
  return `BCa 95 % CI [${low.toFixed(4)}, ${high.toFixed(4)}] around median ${median.toFixed(4)} (relative half-width ${(relWidth * 100).toFixed(1)} %). Narrower is more precise; the adaptive-stopping threshold targets ≤ 5 %.`;
}

function magnitudeLabel(magnitude: CliffsDeltaMagnitude): string {
  return magnitude;
}
