import { describe, expect, it } from 'vitest';

import { measureTimerResolutionNs } from '../../src/instrumentation/TimerCalibration';

describe('measureTimerResolutionNs', () => {
  it('returns a positive integer number of nanoseconds on a real clock', () => {
    const ns = measureTimerResolutionNs({ samples: 8 });
    // Under jsdom the resolution is coarse (ms granularity), but the
    // probe must still report a positive value.
    expect(ns).not.toBeNull();
    expect(ns!).toBeGreaterThan(0);
    expect(Number.isInteger(ns)).toBe(true);
  });

  it('returns null when the clock never advances within the spin budget', () => {
    const stuckClock = { now: () => 42 };
    const ns = measureTimerResolutionNs({
      samples: 4,
      maxSpinsPerSample: 50,
      clock: stuckClock,
    });
    expect(ns).toBeNull();
  });

  it('computes the median of observed deltas, not the min or max', () => {
    // Deterministic clock that advances by [3, 3, 10, 3, 3] ms per sample.
    // Median of [3, 3, 3, 3, 10] = 3 ms = 3_000_000 ns.
    const deltasMs = [3, 3, 10, 3, 3];
    let t = 0;
    let sampleIdx = 0;
    let firstReadOfSample = true;
    const clock = {
      now: () => {
        if (firstReadOfSample) {
          firstReadOfSample = false;
          return t;
        }
        const delta = deltasMs[sampleIdx] ?? 1;
        t += delta;
        sampleIdx++;
        firstReadOfSample = true;
        return t;
      },
    };
    const ns = measureTimerResolutionNs({ samples: deltasMs.length, clock });
    expect(ns).toBe(3_000_000);
  });
});
