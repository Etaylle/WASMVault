import { describe, expect, it } from 'vitest';

import { InMemoryTelemetryRepository } from '../../src/persistence/InMemoryTelemetryRepository';
import { TelemetryService } from '../../src/telemetry/telemetryService';

const fakeEnv = {
  id: 'env-test',
  capturedAt: 0,
  userAgent: 'test',
  platform: 'test',
  cpuCores: 1,
  deviceMemoryGB: null,
  screenResolution: '0x0',
  devicePixelRatio: 1,
  wasmFeatures: { simd: false, threads: false, bulkMemory: false, referenceTypes: false },
  crossOriginIsolated: false,
  timerResolutionNs: null,
  contentionCv: null,
  contended: false,
  gcObserverAvailable: false,
};

function makeService(options: { repo?: InMemoryTelemetryRepository } = {}) {
  const repo = options.repo ?? new InMemoryTelemetryRepository();
  let idCounter = 0;
  let nowCounter = 1_700_000_000_000;
  const service = new TelemetryService({
    repository: repo,
    generateId: () => `id-${++idCounter}`,
    clock: { now: () => ++nowCounter },
    captureEnvironment: async () => fakeEnv,
  });
  return { service, repo };
}

describe('TelemetryService', () => {
  it('sink is a no-op before consent is granted', async () => {
    const { service, repo } = makeService();
    service.sink().record({
      action: 'upload',
      algorithm: 'sha256',
      engine: 'js',
      inputSize: 100,
      durationMs: 12,
    });
    expect((await repo.listEntries()).length).toBe(0);
  });

  it('grantConsentAndEnable starts a session and records consent', async () => {
    const { service, repo } = makeService();
    const status = await service.grantConsentAndEnable();
    expect(status.consentGranted).toBe(true);
    expect(status.enabled).toBe(true);
    expect(status.sessionId).not.toBeNull();
    const consent = await repo.getConsent();
    expect(consent?.consentVersion).toBe(1);
    const sessions = await repo.listSessions();
    expect(sessions).toHaveLength(1);
  });

  it('records entries after consent + enable', async () => {
    const { service, repo } = makeService();
    await service.grantConsentAndEnable();
    service.sink().record({
      action: 'filter',
      algorithm: 'grayscale',
      engine: 'wasm',
      inputSize: 1024,
      durationMs: 3.5,
    });
    await new Promise((r) => setTimeout(r, 0));
    const entries = await repo.listEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0]!.action).toBe('filter');
    expect(entries[0]!.algorithm).toBe('grayscale');
    expect(entries[0]!.engine).toBe('wasm');
  });

  it('disableForSession stops recording but keeps consent', async () => {
    const { service, repo } = makeService();
    await service.grantConsentAndEnable();
    await service.disableForSession();
    service.sink().record({
      action: 'sort',
      algorithm: 'array-sort-name',
      engine: 'js',
      inputSize: 5,
      durationMs: 0.1,
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(await repo.listEntries()).toHaveLength(0);
    expect(await repo.getConsent()).not.toBeNull();
  });

  it('revokeAndClear wipes every row', async () => {
    const { service, repo } = makeService();
    await service.grantConsentAndEnable();
    service.sink().record({
      action: 'upload',
      algorithm: 'sha256',
      engine: 'js',
      inputSize: 10,
      durationMs: 1,
    });
    await new Promise((r) => setTimeout(r, 0));
    await service.revokeAndClear();
    expect(await repo.getConsent()).toBeNull();
    expect(await repo.listEntries()).toHaveLength(0);
    expect(await repo.listSessions()).toHaveLength(0);
  });
});
