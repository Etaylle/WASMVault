import { describe, expect, it } from 'vitest';

import type { ConfigResult, ExperimentResults } from '../../src/experiment/ExperimentController';
import type { MatrixParams, TestConfig } from '../../src/experiment/TestMatrix';
import { assembleSavedRun } from '../../src/persistence/assembleSavedRun';
import type { StoredEnvironment } from '../../src/persistence/schemas';

const matrix: MatrixParams = {
  entries: [{ category: 'sort', algorithm: 'quicksort', sizes: [1024], variants: ['random'] }],
  engines: ['js'],
  iterations: { cold: 1, warmup: 5, measure: 30 },
  cooldownMs: 0,
  masterSeed: 42,
};

const environment: StoredEnvironment = {
  id: 'env-X',
  capturedAt: 1000,
  userAgent: 'test',
  platform: 'test',
  cpuCores: 4,
  deviceMemoryGB: null,
  screenResolution: '1x1',
  devicePixelRatio: 1,
  wasmFeatures: { simd: false, threads: false, bulkMemory: false, referenceTypes: false },
  crossOriginIsolated: false,
  timerResolutionNs: null,
  contentionCv: null,
  contended: false,
  gcObserverAvailable: false,
};

function fakeConfigResult(
  configId: string,
  measurementCount: number,
  error?: string,
): ConfigResult {
  const config: TestConfig = {
    id: configId,
    category: 'sort',
    algorithm: 'quicksort',
    size: 1024,
    variant: 'random',
    engine: 'js',
    seed: 7,
    iterations: { cold: 1, warmup: 5, measure: measurementCount },
    cooldownMs: 0,
    params: {},
  };
  const measurements = Array.from({ length: measurementCount }, (_, i) => ({
    timings: { transferInMs: 0.5, computeMs: 1 + i, transferOutMs: 0.25 },
    heap: {
      heapBefore: null,
      heapAfter: null,
      peakHeap: null,
      wasmMemoryBytes: null,
      wasmMemoryGrowth: null,
    },
    gcDuring: null,
  }));
  const base: ConfigResult = {
    config,
    stats: {
      compute: {
        n: measurementCount,
        mean: 0,
        median: 0,
        stdDev: 0,
        p50: 0,
        p95: 0,
        p99: 0,
        ci95: [0, 0],
      },
      transferIn: {
        n: measurementCount,
        mean: 0.5,
        median: 0.5,
        stdDev: 0,
        p50: 0.5,
        p95: 0.5,
        p99: 0.5,
        ci95: [0.5, 0.5],
      },
      transferOut: {
        n: measurementCount,
        mean: 0.25,
        median: 0.25,
        stdDev: 0,
        p50: 0.25,
        p95: 0.25,
        p99: 0.25,
        ci95: [0.25, 0.25],
      },
      peakHeapBytes: null,
      wasmMemoryBytes: null,
    },
    measurements,
    outlierFlags: measurements.map(() => false),
    outputHash: 'de'.repeat(32),
    outputBytes: new Uint8Array([1, 2, 3]),
    parityStatus: 'unpaired',
    status: error === undefined ? 'ok' : 'error',
    contended: false,
    thermalTrend: null,
    normality: null,
  };
  return error === undefined ? base : { ...base, error };
}

describe('assembleSavedRun', () => {
  it('produces StoredRun with correct metadata', () => {
    const experiment: ExperimentResults = {
      configs: new Map([['cfg-a', fakeConfigResult('cfg-a', 3)]]),
      initialContention: null,
      groupComparisons: [],
    };
    const saved = assembleSavedRun({
      experiment,
      environment,
      runId: 'run-Z',
      createdAt: 2_000,
      masterSeed: 42,
      matrixParamsSnapshot: matrix,
      appVersion: null,
      preFlight: null,
      campaignId: null,
    });
    expect(saved.run).toEqual({
      id: 'run-Z',
      createdAt: 2_000,
      environmentId: 'env-X',
      masterSeed: 42,
      matrixParamsSnapshot: matrix,
      appVersion: null,
      replayOf: null,
      groupComparisons: [],
      preFlight: null,
      campaignId: null,
    });
    expect(saved.environment).toBe(environment);
  });

  it('flattens measurements with monotonic iteration indices per config', () => {
    const experiment: ExperimentResults = {
      configs: new Map([
        ['cfg-a', fakeConfigResult('cfg-a', 3)],
        ['cfg-b', fakeConfigResult('cfg-b', 2)],
      ]),
      initialContention: null,
      groupComparisons: [],
    };
    const saved = assembleSavedRun({
      experiment,
      environment,
      runId: 'run-Z',
      createdAt: 2_000,
      masterSeed: 42,
      matrixParamsSnapshot: matrix,
      appVersion: null,
      preFlight: null,
      campaignId: null,
    });
    expect(saved.measurements).toHaveLength(5);
    const byConfig = new Map<string, number[]>();
    for (const m of saved.measurements) {
      const list = byConfig.get(m.configId) ?? [];
      list.push(m.iteration);
      byConfig.set(m.configId, list);
    }
    expect(byConfig.get('cfg-a')).toEqual([0, 1, 2]);
    expect(byConfig.get('cfg-b')).toEqual([0, 1]);
  });

  it('preserves timings and heap fields from MeasurementRecord', () => {
    const experiment: ExperimentResults = {
      configs: new Map([['cfg-a', fakeConfigResult('cfg-a', 3)]]),
      initialContention: null,
      groupComparisons: [],
    };
    const saved = assembleSavedRun({
      experiment,
      environment,
      runId: 'run-Z',
      createdAt: 0,
      masterSeed: 0,
      matrixParamsSnapshot: matrix,
      appVersion: null,
      preFlight: null,
      campaignId: null,
    });
    expect(saved.measurements[0]!.computeMs).toBe(1);
    expect(saved.measurements[1]!.computeMs).toBe(2);
    expect(saved.measurements[2]!.computeMs).toBe(3);
    expect(saved.measurements[0]!.transferInMs).toBe(0.5);
    expect(saved.measurements[0]!.transferOutMs).toBe(0.25);
  });

  it('propagates error field when present, omits it otherwise', () => {
    const experiment: ExperimentResults = {
      configs: new Map([
        ['cfg-ok', fakeConfigResult('cfg-ok', 1)],
        ['cfg-err', fakeConfigResult('cfg-err', 0, 'boom')],
      ]),
      initialContention: null,
      groupComparisons: [],
    };
    const saved = assembleSavedRun({
      experiment,
      environment,
      runId: 'run-Z',
      createdAt: 0,
      masterSeed: 0,
      matrixParamsSnapshot: matrix,
      appVersion: null,
      preFlight: null,
      campaignId: null,
    });
    const ok = saved.configs.find((c) => c.configId === 'cfg-ok')!;
    const err = saved.configs.find((c) => c.configId === 'cfg-err')!;
    expect('error' in ok).toBe(false);
    expect(err.error).toBe('boom');
  });

  it('does not persist outputBytes (dropped per Phase 6 decision)', () => {
    const experiment: ExperimentResults = {
      configs: new Map([['cfg-a', fakeConfigResult('cfg-a', 1)]]),
      initialContention: null,
      groupComparisons: [],
    };
    const saved = assembleSavedRun({
      experiment,
      environment,
      runId: 'run-Z',
      createdAt: 0,
      masterSeed: 0,
      matrixParamsSnapshot: matrix,
      appVersion: null,
      preFlight: null,
      campaignId: null,
    });
    expect(saved.configs[0]).not.toHaveProperty('outputBytes');
  });
});
