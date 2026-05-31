import { describe, expect, it } from 'vitest';

import { ExperimentController } from '../../src/experiment/ExperimentController';
import type { ControllerProgressEvent } from '../../src/experiment/ExperimentController';
import type { ProgressEvent } from '../../src/experiment/BenchmarkRunner';
import { InlineWorkerRunner } from '../../src/experiment/InlineWorkerRunner';
import { runOneConfig, type RunOneConfigDeps } from '../../src/experiment/runOneConfig';
import type { TestConfig } from '../../src/experiment/TestMatrix';

const baseConfig: TestConfig = {
  id: 'test:noop:1024:random:js',
  category: 'hash',
  algorithm: 'noop',
  size: 1024,
  variant: 'random',
  engine: 'js',
  seed: 42,
  iterations: { cold: 1, warmup: 5, measure: 30 },
  cooldownMs: 0,
  params: {},
};

function makeDeps(events: ProgressEvent[], opts?: { computeMs?: number }): RunOneConfigDeps {
  return {
    execute: () => ({
      output: new Uint8Array([1]),
      timings: { transferInMs: 0, computeMs: opts?.computeMs ?? 5, transferOutMs: 0 },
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
    onProgress: (ev) => events.push(ev),
  };
}

describe('runOneConfig — progress events', () => {
  it('emits cold / warmup / measure phases in order', async () => {
    const events: ProgressEvent[] = [];
    await runOneConfig(baseConfig, makeDeps(events));
    const phases = events.map((e) => e.phase);
    // cold×2 + warmup×6 + measure×31 = 39 events
    expect(phases[0]).toBe('cold');
    expect(phases[phases.length - 1]).toBe('measure');
    const firstWarmup = phases.indexOf('warmup');
    const firstMeasure = phases.indexOf('measure');
    expect(firstWarmup).toBeGreaterThan(0);
    expect(firstMeasure).toBeGreaterThan(firstWarmup);
  });

  it('measure progress monotonically increases from 0 to N', async () => {
    const events: ProgressEvent[] = [];
    await runOneConfig(baseConfig, makeDeps(events));
    const measureEvents = events.filter((e) => e.phase === 'measure');
    expect(measureEvents[0]!.current).toBe(0);
    expect(measureEvents[measureEvents.length - 1]!.current).toBe(30);
    for (let i = 1; i < measureEvents.length; i++) {
      expect(measureEvents[i]!.current).toBeGreaterThanOrEqual(measureEvents[i - 1]!.current);
    }
  });

  it('escalation to 100 continues measure events up to 100 of 100', async () => {
    const events: ProgressEvent[] = [];
    await runOneConfig(baseConfig, makeDeps(events, { computeMs: 0.1 }));
    const measureEvents = events.filter((e) => e.phase === 'measure');
    const last = measureEvents[measureEvents.length - 1]!;
    expect(last.current).toBe(100);
    expect(last.total).toBe(100);
  });

  it('without onProgress, runs cleanly (backward compat)', async () => {
    const rest: RunOneConfigDeps = {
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
    const result = await runOneConfig(baseConfig, rest);
    expect(result.status).toBe('ok');
    expect(result.runs.length).toBe(30);
  });
});

describe('ExperimentController — progress events', () => {
  const config: TestConfig = { ...baseConfig, id: 'test:noop:1:random:js' };
  const runnerDeps: RunOneConfigDeps = {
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

  it('emits config-start, phase events, and config-done in order', async () => {
    const events: ControllerProgressEvent[] = [];
    const controller = new ExperimentController(() => new InlineWorkerRunner(runnerDeps));
    await controller.run([config], { onProgress: (e) => events.push(e) });
    expect(events[0]!.kind).toBe('config-start');
    expect(events[events.length - 1]!.kind).toBe('config-done');
    const phaseEvents = events.filter((e) => e.kind === 'phase');
    expect(phaseEvents.length).toBeGreaterThan(0);
  });

  it('config-done carries the config status', async () => {
    const events: ControllerProgressEvent[] = [];
    const controller = new ExperimentController(() => new InlineWorkerRunner(runnerDeps));
    await controller.run([config], { onProgress: (e) => events.push(e) });
    const done = events.find((e) => e.kind === 'config-done');
    expect(done).toBeDefined();
    if (done && done.kind === 'config-done') {
      expect(done.status).toBe('ok');
    }
  });

  it('emits config-start index + total for multi-config matrix', async () => {
    const configs = [config, { ...config, id: 'test:noop:2:random:js' }];
    const events: ControllerProgressEvent[] = [];
    const controller = new ExperimentController(() => new InlineWorkerRunner(runnerDeps));
    await controller.run(configs, { onProgress: (e) => events.push(e) });
    const starts = events.filter((e) => e.kind === 'config-start');
    expect(starts).toHaveLength(2);
    if (starts[0]?.kind === 'config-start') {
      expect(starts[0].index).toBe(0);
      expect(starts[0].total).toBe(2);
    }
    if (starts[1]?.kind === 'config-start') {
      expect(starts[1].index).toBe(1);
      expect(starts[1].total).toBe(2);
    }
  });

  it('still works without onProgress (backward compat)', async () => {
    const controller = new ExperimentController(() => new InlineWorkerRunner(runnerDeps));
    const result = await controller.run([config]);
    expect(result.configs.size).toBe(1);
  });
});
