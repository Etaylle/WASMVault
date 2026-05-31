import { describe, expect, it } from 'vitest';

import { ExperimentController } from '../../src/experiment/ExperimentController';
import { InlineWorkerRunner } from '../../src/experiment/InlineWorkerRunner';
import type { RunOneConfigDeps } from '../../src/experiment/runOneConfig';
import {
  generateMatrix,
  type MatrixParams,
  type TestConfig,
} from '../../src/experiment/TestMatrix';

const baseMatrix: MatrixParams = {
  entries: [
    {
      category: 'hash',
      algorithm: 'sha256',
      sizes: [1024],
      variants: ['random'],
    },
    {
      category: 'sort',
      algorithm: 'quicksort',
      sizes: [500],
      variants: ['random'],
    },
  ],
  engines: ['js', 'wasm'],
  iterations: { cold: 1, warmup: 5, measure: 30 },
  cooldownMs: 0,
  masterSeed: 42,
};

type PerEngineBehavior = (config: TestConfig) => {
  output: Uint8Array;
  computeMs: number;
};

function buildController(behavior: PerEngineBehavior): ExperimentController {
  const deps: RunOneConfigDeps = {
    execute: (config) => {
      const { output, computeMs } = behavior(config);
      return {
        output,
        timings: { transferInMs: 0.5, computeMs, transferOutMs: 0.25 },
        heap: {
          heapBefore: null,
          heapAfter: null,
          peakHeap: null,
          wasmMemoryBytes: null,
          wasmMemoryGrowth: null,
        },
      };
    },
    sleep: () => Promise.resolve(),
    // Stable stub hash: SHA-256-like — hash deterministically maps bytes to a 32-byte digest.
    hash: (bytes) => {
      const out = new Uint8Array(32);
      let x = 0;
      for (const b of bytes) x = (x * 31 + b) & 0xff;
      out.fill(x);
      return out;
    },
  };
  return new ExperimentController(() => new InlineWorkerRunner(deps));
}

function identicalOutputBehavior(): PerEngineBehavior {
  return (config) => {
    // Same bytes regardless of engine — js and wasm parity should be OK.
    const bytes = new Uint8Array([1, 2, 3, 4]);
    return { output: bytes, computeMs: 5 + (config.engine === 'js' ? 1 : 0) };
  };
}

function divergentOutputBehavior(): PerEngineBehavior {
  return (config) => {
    const bytes =
      config.engine === 'js' ? new Uint8Array([1, 2, 3, 4]) : new Uint8Array([1, 2, 3, 5]);
    return { output: bytes, computeMs: 5 };
  };
}

describe('ExperimentController', () => {
  it('runs every config in the matrix and aggregates stats', async () => {
    const matrix = generateMatrix(baseMatrix);
    const controller = buildController(identicalOutputBehavior());
    const results = await controller.run(matrix);

    expect(results.configs.size).toBe(matrix.length);
    for (const result of results.configs.values()) {
      expect(result.status).toBe('ok');
      expect(result.stats.compute.n).toBe(30);
      expect(result.stats.transferIn.mean).toBeCloseTo(0.5, 6);
      expect(result.stats.transferOut.mean).toBeCloseTo(0.25, 6);
      expect(result.outlierFlags).toHaveLength(30);
    }
  });

  it('flags JS vs Wasm parity as ok when outputs match exactly', async () => {
    const controller = buildController(identicalOutputBehavior());
    const results = await controller.run(generateMatrix(baseMatrix));
    for (const result of results.configs.values()) {
      expect(result.parityStatus).toBe('ok');
    }
  });

  it('flags both sides invalid when JS and Wasm outputs diverge', async () => {
    const controller = buildController(divergentOutputBehavior());
    const results = await controller.run(generateMatrix(baseMatrix));
    for (const result of results.configs.values()) {
      expect(result.parityStatus).toBe('invalid');
    }
  });

  it('leaves unpaired configs as "unpaired"', async () => {
    // Only JS engine in matrix — no wasm counterpart.
    const controller = buildController(identicalOutputBehavior());
    const results = await controller.run(generateMatrix({ ...baseMatrix, engines: ['js'] }));
    for (const result of results.configs.values()) {
      expect(result.parityStatus).toBe('unpaired');
    }
  });

  it('results survive terminate() — runner is disposed after each config', async () => {
    const terminated: string[] = [];
    const innerDeps: RunOneConfigDeps = {
      execute: () => ({
        output: new Uint8Array([1]),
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
      hash: (b) => new Uint8Array(32).fill(b[0] ?? 0),
    };
    const factory = () => {
      let currentConfigId = '';
      const runner = new InlineWorkerRunner(innerDeps);
      const origTerminate = runner.terminate.bind(runner);
      const origRun = runner.run.bind(runner);
      runner.run = async (msg) => {
        currentConfigId = msg.config.id;
        return origRun(msg);
      };
      runner.terminate = () => {
        terminated.push(currentConfigId);
        origTerminate();
      };
      return runner;
    };

    const controller = new ExperimentController(factory);
    const matrix = generateMatrix({ ...baseMatrix, engines: ['js'] });
    await controller.run(matrix);
    expect(terminated.sort()).toEqual(matrix.map((c) => c.id).sort());
  });

  it('marks parity skipped when one side errored', async () => {
    const deps: RunOneConfigDeps = {
      execute: (config) => {
        if (config.engine === 'wasm') throw new Error('wasm kaboom');
        return {
          output: new Uint8Array([1]),
          timings: { transferInMs: 0, computeMs: 5, transferOutMs: 0 },
          heap: {
            heapBefore: null,
            heapAfter: null,
            peakHeap: null,
            wasmMemoryBytes: null,
            wasmMemoryGrowth: null,
          },
        };
      },
      sleep: () => Promise.resolve(),
      hash: (b) => new Uint8Array(32).fill(b[0] ?? 0),
    };
    const controller = new ExperimentController(() => new InlineWorkerRunner(deps));
    const results = await controller.run(generateMatrix(baseMatrix));
    for (const result of results.configs.values()) {
      expect(result.parityStatus).toBe('skipped');
      if (result.config.engine === 'wasm') {
        expect(result.status).toBe('error');
        expect(result.error).toContain('wasm kaboom');
      } else {
        expect(result.status).toBe('ok');
      }
    }
  });
});
