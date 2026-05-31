import type { MatrixParams, TestConfig } from '../../src/experiment/TestMatrix';
import type {
  SavedRun,
  StoredConfigResult,
  StoredEnvironment,
  StoredMeasurement,
  StoredRun,
} from '../../src/persistence/schemas';

export interface FakeRunOptions {
  readonly runId?: string;
  readonly createdAt?: number;
  readonly masterSeed?: number;
  readonly environmentId?: string;
  readonly configs?: readonly FakeConfigSpec[];
}

export interface FakeConfigSpec {
  readonly id: string;
  readonly measureCount?: number;
}

const DEFAULT_MATRIX: MatrixParams = {
  entries: [
    {
      category: 'sort',
      algorithm: 'quicksort',
      sizes: [1024],
      variants: ['random'],
    },
  ],
  engines: ['js', 'wasm'],
  iterations: { cold: 1, warmup: 5, measure: 30 },
  cooldownMs: 0,
  masterSeed: 42,
};

function fakeConfig(id: string): TestConfig {
  return {
    id,
    category: 'sort',
    algorithm: 'quicksort',
    size: 1024,
    variant: 'random',
    engine: id.endsWith(':wasm') ? 'wasm' : 'js',
    seed: 7,
    iterations: { cold: 1, warmup: 5, measure: 30 },
    cooldownMs: 0,
    params: {},
  };
}

export function makeFakeSavedRun(opts: FakeRunOptions = {}): SavedRun {
  const runId = opts.runId ?? 'run-test-1';
  const createdAt = opts.createdAt ?? 1_700_000_000_000;
  const masterSeed = opts.masterSeed ?? 42;
  const environmentId = opts.environmentId ?? 'env-test-1';
  const configSpecs = opts.configs ?? [{ id: 'sort:quicksort:1024:random:js', measureCount: 3 }];

  const environment: StoredEnvironment = {
    id: environmentId,
    capturedAt: createdAt,
    userAgent: 'test-ua',
    platform: 'test-platform',
    cpuCores: 4,
    deviceMemoryGB: 8,
    screenResolution: '1920x1080',
    devicePixelRatio: 2,
    wasmFeatures: { simd: true, threads: false, bulkMemory: true, referenceTypes: true },
    crossOriginIsolated: true,
    timerResolutionNs: 5_000,
    contentionCv: 0.02,
    contended: false,
    gcObserverAvailable: false,
  };

  const run: StoredRun = {
    id: runId,
    createdAt,
    environmentId,
    masterSeed,
    matrixParamsSnapshot: DEFAULT_MATRIX,
    appVersion: {
      gitSha: 'testsha0',
      wasmHashes: null,
      jsBundleHashes: null,
    },
    replayOf: null,
    groupComparisons: null,
    preFlight: null,
    campaignId: null,
  };

  const configs: StoredConfigResult[] = [];
  const measurements: StoredMeasurement[] = [];
  for (const spec of configSpecs) {
    const count = spec.measureCount ?? 3;
    const cfg = fakeConfig(spec.id);
    const computeSamples = Array.from({ length: count }, (_, i) => 5 + i * 0.25);
    configs.push({
      runId,
      configId: spec.id,
      config: cfg,
      stats: {
        compute: fakeStats(computeSamples),
        transferIn: fakeStats(computeSamples.map(() => 0.5)),
        transferOut: fakeStats(computeSamples.map(() => 0.25)),
        peakHeapBytes: null,
        wasmMemoryBytes: null,
      },
      outlierFlags: computeSamples.map(() => false),
      outputHash: 'ab'.repeat(32),
      parityStatus: 'ok',
      status: 'ok',
      contended: false,
      thermalTrend: null,
      normality: null,
    });
    computeSamples.forEach((computeMs, iteration) => {
      measurements.push({
        runId,
        configId: spec.id,
        iteration,
        transferInMs: 0.5,
        computeMs,
        transferOutMs: 0.25,
        heapBefore: null,
        heapAfter: null,
        peakHeap: null,
        gcDuring: null,
        wasmMemoryBytes: null,
        wasmMemoryGrowth: null,
      });
    });
  }

  return { run, environment, configs, measurements };
}

function fakeStats(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mean = sorted.reduce((s, v) => s + v, 0) / sorted.length;
  return {
    n: sorted.length,
    mean,
    median: sorted[Math.floor(sorted.length / 2)] ?? 0,
    stdDev: 0,
    p50: sorted[Math.floor(sorted.length / 2)] ?? 0,
    p95: sorted[sorted.length - 1] ?? 0,
    p99: sorted[sorted.length - 1] ?? 0,
    ci95: [sorted[0] ?? 0, sorted[sorted.length - 1] ?? 0] as const,
  };
}
