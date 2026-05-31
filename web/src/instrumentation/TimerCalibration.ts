/**
 * Timer calibration probe (Phase 10.2 — measurement hardening).
 *
 * Measures the *actual* `performance.now()` resolution on the current
 * browser by sampling the smallest observable delta between successive
 * reads. Browsers cap the clock to defend against timing side-channels;
 * the ceiling is 5 µs with cross-origin isolation, 100 µs without, and
 * the real value in a given session may be anywhere between.
 *
 * Storing the *measured* value in the environment fingerprint lets the
 * thesis report "Chrome 138 on M2 Mac: 5.0 µs" instead of "assumed
 * 5 µs" — which matters when sub-millisecond runs sit close to the
 * timer floor.
 */

export interface TimerCalibrationOptions {
  /** How many smallest-delta samples to average. Default 32. */
  readonly samples?: number;
  /** Upper bound on inner-loop spins per sample, to keep the probe bounded. */
  readonly maxSpinsPerSample?: number;
  /** Clock source — swappable for deterministic tests. */
  readonly clock?: { now(): number };
}

const DEFAULT_SAMPLES = 32;
const DEFAULT_MAX_SPINS = 100_000;

/**
 * Returns the median observed `performance.now()` resolution in
 * nanoseconds. Never returns 0 — if the clock fails to advance within
 * `maxSpinsPerSample`, the sample is skipped; if every sample times out
 * the function returns `null` to signal "resolution unavailable".
 */
export function measureTimerResolutionNs(options: TimerCalibrationOptions = {}): number | null {
  const samples = options.samples ?? DEFAULT_SAMPLES;
  const maxSpins = options.maxSpinsPerSample ?? DEFAULT_MAX_SPINS;
  const clock = options.clock ?? performance;

  const deltasMs: number[] = [];
  for (let i = 0; i < samples; i++) {
    const start = clock.now();
    let now = start;
    let spins = 0;
    while (now === start && spins < maxSpins) {
      now = clock.now();
      spins++;
    }
    if (now !== start) {
      deltasMs.push(now - start);
    }
  }
  if (deltasMs.length === 0) return null;

  deltasMs.sort((a, b) => a - b);
  const mid = Math.floor(deltasMs.length / 2);
  const medianMs =
    deltasMs.length % 2 === 0 ? (deltasMs[mid - 1]! + deltasMs[mid]!) / 2 : deltasMs[mid]!;
  return Math.round(medianMs * 1_000_000);
}
