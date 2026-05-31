import { describe, expect, it } from 'vitest';

import { InlineWorkerRunner } from '../../src/experiment/InlineWorkerRunner';
import type { RunOneConfigDeps } from '../../src/experiment/runOneConfig';
import type { TestConfig } from '../../src/experiment/TestMatrix';

const config: TestConfig = {
  id: 'inline:noop:1024:random:js',
  category: 'hash',
  algorithm: 'noop',
  size: 1024,
  variant: 'random',
  engine: 'js',
  seed: 7,
  iterations: { cold: 1, warmup: 5, measure: 30 },
  cooldownMs: 0,
  params: {},
};

function fastDeps(): RunOneConfigDeps {
  return {
    execute: () => ({
      output: new Uint8Array([7]),
      timings: { transferInMs: 0, computeMs: 5, transferOutMs: 0 },
      heap: {
        heapBefore: null,
        heapAfter: null,
        peakHeap: null,
        wasmMemoryBytes: null,
        wasmMemoryGrowth: null,
      },
    }),
    sleep: () => Promise.resolve(),
    hash: (bytes) => new Uint8Array(32).fill(bytes[0] ?? 0),
  };
}

describe('InlineWorkerRunner', () => {
  it('delegates to runOneConfig and returns the result', async () => {
    const runner = new InlineWorkerRunner(fastDeps());
    const result = await runner.run({ config });
    expect(result.configId).toBe(config.id);
    expect(result.status).toBe('ok');
    expect(result.runs).toHaveLength(30);
    runner.terminate();
  });

  it('terminate() is safe to call multiple times', () => {
    const runner = new InlineWorkerRunner(fastDeps());
    runner.terminate();
    runner.terminate();
  });

  it('instances are independent — state does not leak between runs', async () => {
    const a = new InlineWorkerRunner(fastDeps());
    const b = new InlineWorkerRunner(fastDeps());
    const [ra, rb] = await Promise.all([a.run({ config }), b.run({ config })]);
    expect(ra.runs).toHaveLength(30);
    expect(rb.runs).toHaveLength(30);
    a.terminate();
    b.terminate();
  });
});
