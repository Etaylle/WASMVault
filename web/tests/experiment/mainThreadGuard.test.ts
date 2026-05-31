import { describe, expect, it } from 'vitest';

import { assertWorkerScope, runOneConfig } from '../../src/experiment/runOneConfig';
import type { RunOneConfigDeps } from '../../src/experiment/runOneConfig';
import type { TestConfig } from '../../src/experiment/TestMatrix';

const config: TestConfig = {
  id: 'test',
  category: 'sort',
  algorithm: 'quicksort',
  size: 8,
  variant: 'random',
  engine: 'js',
  seed: 1,
  iterations: { cold: 1, warmup: 1, measure: 2 },
  cooldownMs: 0,
  params: {},
};

const deps: RunOneConfigDeps = {
  execute: () => ({
    output: new Uint8Array([1]),
    timings: { transferInMs: 0, computeMs: 1, transferOutMs: 0 },
    heap: {
      heapBefore: null,
      heapAfter: null,
      peakHeap: null,
      wasmMemoryBytes: null,
      wasmMemoryGrowth: null,
    },
  }),
  sleep: () => Promise.resolve(),
  hash: (b) => new Uint8Array(32).fill(b[0] ?? 0),
};

describe('Phase 10.6 — main-thread guard', () => {
  it('assertWorkerScope throws when `document` is present', () => {
    // jsdom exposes `document`, so the check should fire unconditionally.
    expect(() => assertWorkerScope()).toThrow(/outside a worker scope/);
  });

  it('assertWorkerScope passes when `document` is undefined', () => {
    const original = (globalThis as { document?: unknown }).document;
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      get: () => undefined,
    });
    try {
      expect(() => assertWorkerScope()).not.toThrow();
    } finally {
      Object.defineProperty(globalThis, 'document', {
        configurable: true,
        value: original,
      });
    }
  });

  it('runOneConfig surfaces the guard as an error-status WorkerResult', async () => {
    const result = await runOneConfig(config, { ...deps, assertWorkerScope });
    expect(result.status).toBe('error');
    expect(result.error).toMatch(/outside a worker scope/);
  });

  it('runOneConfig ignores the guard when the caller omits it', async () => {
    const result = await runOneConfig(config, deps);
    expect(result.status).toBe('ok');
  });
});
