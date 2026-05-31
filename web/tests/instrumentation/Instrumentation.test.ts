import { describe, expect, it } from 'vitest';

import { measureWithPhases } from '../../src/instrumentation/Instrumentation';
import { FakeEngine } from '../helpers/FakeEngine';

describe('measureWithPhases — unphased (JS)', () => {
  it('records computeMs and returns the output', () => {
    const engine = new FakeEngine<number, number>({ sleepMs: 10, output: (x) => x + 1 });
    const run = measureWithPhases({ compute: () => engine.run(41) });
    expect(run.output).toBe(42);
    expect(run.timings.transferInMs).toBe(0);
    expect(run.timings.transferOutMs).toBe(0);
    // ±50% tolerance because busy-wait + CI variance can add jitter
    expect(run.timings.computeMs).toBeGreaterThanOrEqual(8);
    expect(run.timings.computeMs).toBeLessThan(50);
  });

  it('zero-sleep op returns a non-negative computeMs', () => {
    const run = measureWithPhases({ compute: () => 'ok' });
    expect(run.output).toBe('ok');
    expect(run.timings.computeMs).toBeGreaterThanOrEqual(0);
  });
});

describe('measureWithPhases — phased (Wasm)', () => {
  it('separates the three phases proportionally to their busy-waits', () => {
    const busyWait = (ms: number): void => {
      const until = performance.now() + ms;
      while (performance.now() < until) {
        /* burn */
      }
    };
    interface Handle {
      ptr: number;
    }
    interface Mid {
      handle: Handle;
      outPtr: number;
    }
    const run = measureWithPhases({
      transferIn: (): Handle => {
        busyWait(5);
        return { ptr: 123 };
      },
      compute: (handle: Handle): Mid => {
        busyWait(20);
        return { handle, outPtr: 456 };
      },
      transferOut: (mid: Mid) => {
        busyWait(3);
        return { outPtr: mid.outPtr, done: true };
      },
    });
    expect(run.output).toEqual({ outPtr: 456, done: true });
    expect(run.timings.transferInMs).toBeGreaterThanOrEqual(3);
    expect(run.timings.computeMs).toBeGreaterThanOrEqual(15);
    expect(run.timings.transferOutMs).toBeGreaterThanOrEqual(2);
    // compute must be the largest of the three
    expect(run.timings.computeMs).toBeGreaterThan(run.timings.transferInMs);
    expect(run.timings.computeMs).toBeGreaterThan(run.timings.transferOutMs);
  });

  it('threads transferIn output through compute into transferOut', () => {
    const run = measureWithPhases({
      transferIn: () => 10,
      compute: (handle: number) => handle * 2,
      transferOut: (mid: number) => mid + 1,
    });
    expect(run.output).toBe(21);
  });

  it('heap reading fields exist (null in jsdom)', () => {
    const run = measureWithPhases({ compute: () => 0 });
    expect('heapBefore' in run.heap).toBe(true);
    expect('heapAfter' in run.heap).toBe(true);
    expect('peakHeap' in run.heap).toBe(true);
  });
});
