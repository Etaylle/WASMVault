import { describe, expect, it } from 'vitest';

import { runOneConfig, type RunOneConfigDeps } from '../../src/experiment/runOneConfig';
import type { TestConfig } from '../../src/experiment/TestMatrix';
import type { MeasuredRun } from '../../src/instrumentation';

const baseConfig: TestConfig = {
  id: 'test:noop:1024:random:js',
  category: 'hash',
  algorithm: 'noop',
  size: 1024,
  variant: 'random',
  engine: 'js',
  seed: 42,
  iterations: { cold: 1, warmup: 5, measure: 30 },
  cooldownMs: 100,
  params: {},
};

interface FakeDepsOpts {
  computeMs?: number | ((callIdx: number) => number);
  output?: (callIdx: number) => Uint8Array;
  throwOn?: number;
  constantHashByte?: number;
}

interface FakeDepsResult {
  deps: RunOneConfigDeps;
  calls: { count: number };
  sleepMs: number[];
}

function makeFakeDeps(opts: FakeDepsOpts = {}): FakeDepsResult {
  const calls = { count: 0 };
  const sleepMs: number[] = [];
  const deps: RunOneConfigDeps = {
    execute: (): MeasuredRun<Uint8Array> => {
      const idx = calls.count++;
      if (opts.throwOn !== undefined && idx === opts.throwOn) {
        throw new Error(`execute threw at call ${idx}`);
      }
      const computeMs =
        typeof opts.computeMs === 'function' ? opts.computeMs(idx) : (opts.computeMs ?? 5);
      const output = opts.output?.(idx) ?? new Uint8Array([idx & 0xff]);
      return {
        output,
        timings: { transferInMs: 0, computeMs, transferOutMs: 0 },
        heap: {
          heapBefore: null,
          heapAfter: null,
          peakHeap: null,
          wasmMemoryBytes: null,
          wasmMemoryGrowth: null,
        },
      };
    },
    sleep: (ms) => {
      sleepMs.push(ms);
      return Promise.resolve();
    },
    hash: (bytes) => {
      // Deterministic stub: XOR-reduce to a single byte, return 32 bytes of it.
      let x = opts.constantHashByte ?? 0;
      for (const b of bytes) x ^= b;
      return new Uint8Array(32).fill(x);
    },
  };
  return { deps, calls, sleepMs };
}

describe('runOneConfig', () => {
  it('discards cold + warmup and records exactly `measure` runs', async () => {
    const { deps, calls } = makeFakeDeps({ computeMs: 10 });
    const result = await runOneConfig(baseConfig, deps);
    expect(result.status).toBe('ok');
    expect(result.runs).toHaveLength(30);
    // 1 cold + 5 warmup + 30 measure = 36 execute calls
    expect(calls.count).toBe(36);
  });

  it('sleeps between non-measurement runs and between measured runs', async () => {
    const { deps, sleepMs } = makeFakeDeps({ computeMs: 10 });
    await runOneConfig(baseConfig, deps);
    // 1 after cold + 5 after warmups + 29 between measured = 35 sleeps
    expect(sleepMs).toHaveLength(35);
    expect(sleepMs.every((ms) => ms === 100)).toBe(true);
  });

  it('escalates to 100 runs when median compute time < 1 ms', async () => {
    const { deps, calls } = makeFakeDeps({ computeMs: 0.1 });
    const result = await runOneConfig(baseConfig, deps);
    expect(result.runs).toHaveLength(100);
    // 1 cold + 5 warmup + 30 base + 70 escalated = 106 execute calls
    expect(calls.count).toBe(106);
  });

  it('does NOT escalate when median compute time ≥ 1 ms', async () => {
    const { deps } = makeFakeDeps({ computeMs: 2.5 });
    const result = await runOneConfig(baseConfig, deps);
    expect(result.runs).toHaveLength(30);
  });

  it('does NOT escalate when iterations.measure is already 100', async () => {
    const { deps, calls } = makeFakeDeps({ computeMs: 0.1 });
    const config: TestConfig = {
      ...baseConfig,
      iterations: { cold: 1, warmup: 5, measure: 100 },
    };
    const result = await runOneConfig(config, deps);
    expect(result.runs).toHaveLength(100);
    expect(calls.count).toBe(106);
  });

  it('captures the last recorded output for hashing', async () => {
    const { deps } = makeFakeDeps({
      computeMs: 5,
      output: (idx) => new Uint8Array([idx, idx ^ 0xff]),
    });
    const result = await runOneConfig(baseConfig, deps);
    // last measured call index = 35 (0-indexed: 1 cold + 5 warmup + 30 measure = 36 calls, last index 35)
    expect(result.outputBytes).toEqual(new Uint8Array([35, 35 ^ 0xff]));
    // hash stub XOR-reduces the output bytes; [35, 220] → 35 ^ 220 = 255
    expect(result.outputHash).toBe('ff'.repeat(32));
  });

  it('returns status=error and drains gracefully when execute throws', async () => {
    const { deps } = makeFakeDeps({ computeMs: 1, throwOn: 10 });
    const result = await runOneConfig(baseConfig, deps);
    expect(result.status).toBe('error');
    expect(result.error).toContain('execute threw');
    expect(result.runs).toHaveLength(0);
  });

  it('records per-run timings from the execute response', async () => {
    const { deps } = makeFakeDeps({ computeMs: (idx) => idx * 0.25 });
    const result = await runOneConfig(baseConfig, deps);
    // Runs 0-5 were discarded (cold + 5 warmup). Measured runs start at call idx 6.
    // First measured compute = 6 * 0.25 = 1.5; last = 35 * 0.25 = 8.75
    expect(result.runs[0]!.timings.computeMs).toBe(1.5);
    expect(result.runs.at(-1)!.timings.computeMs).toBe(8.75);
  });
});
