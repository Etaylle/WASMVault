import { afterEach, describe, expect, it } from 'vitest';

import { PhaseTimer } from '../../src/instrumentation/PhaseTimer';
import { installFakeClock } from '../helpers/FakeClock';

describe('PhaseTimer', () => {
  let disposer: (() => void) | null = null;

  afterEach(() => {
    disposer?.();
    disposer = null;
  });

  it('records monotonic marks and returns durations between them', () => {
    disposer = installFakeClock([0, 3.5, 10, 25.25]);
    const timer = new PhaseTimer();
    timer.mark();
    timer.mark();
    timer.mark();
    timer.mark();
    expect(timer.durations()).toEqual([3.5, 6.5, 15.25]);
  });

  it('between(i, j) returns the delta between two specific marks', () => {
    disposer = installFakeClock([10, 20, 50, 80]);
    const timer = new PhaseTimer();
    timer.mark();
    timer.mark();
    timer.mark();
    timer.mark();
    expect(timer.between(0, 3)).toBe(70);
    expect(timer.between(1, 2)).toBe(30);
  });

  it('throws on out-of-range between() indices', () => {
    disposer = installFakeClock([0, 1]);
    const timer = new PhaseTimer();
    timer.mark();
    timer.mark();
    expect(() => timer.between(0, 5)).toThrow(RangeError);
  });

  it('count() reflects the number of marks', () => {
    disposer = installFakeClock([0, 1, 2]);
    const timer = new PhaseTimer();
    expect(timer.count()).toBe(0);
    timer.mark();
    timer.mark();
    expect(timer.count()).toBe(2);
  });

  it('reset() clears state so a timer instance can be reused', () => {
    disposer = installFakeClock([0, 1, 100, 101]);
    const timer = new PhaseTimer();
    timer.mark();
    timer.mark();
    timer.reset();
    expect(timer.count()).toBe(0);
    timer.mark();
    timer.mark();
    expect(timer.durations()).toEqual([1]);
  });

  it('totalMs returns 0 when fewer than two marks', () => {
    disposer = installFakeClock([42]);
    const timer = new PhaseTimer();
    expect(timer.totalMs).toBe(0);
    timer.mark();
    expect(timer.totalMs).toBe(0);
  });

  it('totalMs returns span from first to last mark', () => {
    disposer = installFakeClock([5, 10, 50]);
    const timer = new PhaseTimer();
    timer.mark();
    timer.mark();
    timer.mark();
    expect(timer.totalMs).toBe(45);
  });

  it('works against the real clock with non-negative increasing durations', () => {
    const timer = new PhaseTimer();
    timer.mark();
    for (let i = 0; i < 1_000; i++) {
      /* burn some cycles so the second mark is strictly later */
    }
    timer.mark();
    const durations = timer.durations();
    expect(durations.length).toBe(1);
    expect(durations[0]).toBeGreaterThanOrEqual(0);
  });
});
