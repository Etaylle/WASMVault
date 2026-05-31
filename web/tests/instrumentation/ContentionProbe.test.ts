import { describe, expect, it } from 'vitest';

import { ContentionProbe } from '../../src/instrumentation/ContentionProbe';

/**
 * Build a deterministic clock that returns successive values from the
 * supplied stream. `sampleWorkload` calls `now()` twice per sample, so
 * the stream encodes [t0_a, t1_a, t0_b, t1_b, ...].
 */
function stubClock(stream: readonly number[]) {
  let i = 0;
  return {
    now: (): number => {
      const v = stream[i] ?? stream[stream.length - 1] ?? 0;
      i++;
      return v;
    },
  };
}

describe('ContentionProbe.probe', () => {
  it('reports contended=false when CV stays below the threshold', () => {
    // Every sample takes 10 ms exactly → CV = 0.
    const stream = [0, 10, 20, 30, 40, 50, 60, 70];
    const probe = new ContentionProbe({
      samples: 4,
      threshold: 0.1,
      clock: stubClock(stream),
      workload: () => undefined,
    });
    const reading = probe.probe();
    expect(reading.meanMs).toBe(10);
    expect(reading.cv).toBe(0);
    expect(reading.contended).toBe(false);
    expect(reading.samples).toBe(4);
  });

  it('reports contended=true when CV exceeds the threshold', () => {
    // Deltas: 10, 10, 10, 50 → mean 20, stddev ≈ 17.3, CV ≈ 0.87
    const stream = [0, 10, 20, 30, 40, 50, 60, 110];
    const probe = new ContentionProbe({
      samples: 4,
      threshold: 0.1,
      clock: stubClock(stream),
      workload: () => undefined,
    });
    const reading = probe.probe();
    expect(reading.contended).toBe(true);
    expect(reading.cv).toBeGreaterThan(0.1);
  });

  it('returns thermalTrend=null on first call, a slope on subsequent calls', () => {
    // Two probes: first batch has mean 10ms, second has mean 20ms.
    const firstBatch = [0, 10, 20, 30, 40, 50, 60, 70];
    const secondBatch = [0, 20, 40, 60, 80, 100, 120, 140];
    const probe = new ContentionProbe({
      samples: 4,
      clock: stubClock([...firstBatch, ...secondBatch]),
      workload: () => undefined,
    });
    const first = probe.probe();
    expect(first.thermalTrend).toBeNull();
    const second = probe.probe();
    // History is [10, 20]; slope of y = 10 + 10x → 10 ms per probe call.
    expect(second.thermalTrend).toBeCloseTo(10, 5);
  });
});
