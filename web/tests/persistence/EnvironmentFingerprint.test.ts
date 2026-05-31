import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { captureFingerprint } from '../../src/persistence/EnvironmentFingerprint';

describe('captureFingerprint', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let validateSpy: any;

  beforeEach(() => {
    validateSpy = vi.spyOn(WebAssembly, 'validate');
  });

  afterEach(() => {
    validateSpy?.mockRestore?.();
  });

  it('returns a fingerprint with all required fields', async () => {
    validateSpy.mockReturnValue(true);
    const fp = await captureFingerprint({ now: () => 1_000 });
    expect(fp.id).toMatch(/^[0-9a-f]{64}$/);
    expect(fp.capturedAt).toBe(1_000);
    expect(typeof fp.userAgent).toBe('string');
    expect(typeof fp.platform).toBe('string');
    expect(typeof fp.cpuCores).toBe('number');
    expect(typeof fp.screenResolution).toBe('string');
    expect(typeof fp.devicePixelRatio).toBe('number');
    expect(typeof fp.crossOriginIsolated).toBe('boolean');
    expect(fp.wasmFeatures).toEqual({
      simd: true,
      threads: true,
      bulkMemory: true,
      referenceTypes: true,
    });
  });

  it('produces identical ids for two captures on the same host (ignoring capturedAt)', async () => {
    validateSpy.mockReturnValue(true);
    const a = await captureFingerprint({ now: () => 1_000 });
    const b = await captureFingerprint({ now: () => 1_000 });
    expect(b.id).toBe(a.id);
  });

  it('produces different ids when capturedAt differs (timestamp is part of the fingerprint)', async () => {
    validateSpy.mockReturnValue(true);
    const a = await captureFingerprint({ now: () => 1_000 });
    const b = await captureFingerprint({ now: () => 2_000 });
    expect(b.id).not.toBe(a.id);
  });

  it('reflects feature detection when validate returns false', async () => {
    validateSpy.mockReturnValue(false);
    const fp = await captureFingerprint({ now: () => 1_000 });
    expect(fp.wasmFeatures).toEqual({
      simd: false,
      threads: false,
      bulkMemory: false,
      referenceTypes: false,
    });
  });

  it('returns deviceMemoryGB null when navigator.deviceMemory is absent (jsdom default)', async () => {
    validateSpy.mockReturnValue(true);
    const fp = await captureFingerprint({ now: () => 1_000 });
    // jsdom never exposes deviceMemory; assert null.
    expect(fp.deviceMemoryGB).toBeNull();
  });

  it('records hardening fields: timer resolution, contention, GC observer availability', async () => {
    validateSpy.mockReturnValue(true);
    const fp = await captureFingerprint({ now: () => 1_000 });
    // Timer resolution is either a positive integer (nanoseconds) or null
    // when the probe could not measure a delta.
    expect(fp.timerResolutionNs === null || fp.timerResolutionNs > 0).toBe(true);
    // Startup fingerprint does not yet run the contention probe — that
    // happens pre-run in the ExperimentController. Baseline is null/false.
    expect(fp.contentionCv).toBeNull();
    expect(fp.contended).toBe(false);
    // Availability depends on the host — Node's global PerformanceObserver
    // leaks through jsdom and includes 'gc', real browsers generally
    // require a flag. Either is fine; we just need a boolean.
    expect(typeof fp.gcObserverAvailable).toBe('boolean');
  });

  it('safely handles WebAssembly.validate throwing', async () => {
    validateSpy.mockImplementation(() => {
      throw new Error('simulated host rejection');
    });
    const fp = await captureFingerprint({ now: () => 1_000 });
    expect(fp.wasmFeatures.simd).toBe(false);
    expect(fp.wasmFeatures.threads).toBe(false);
    expect(fp.wasmFeatures.bulkMemory).toBe(false);
    expect(fp.wasmFeatures.referenceTypes).toBe(false);
  });

  // Regression — the SIMD test bytes in EnvironmentFingerprint were
  // previously malformed (body-size byte didn't match content length)
  // and validate() returned false on every host. The check below uses
  // the real WebAssembly.validate against the bytes and asserts SIMD
  // resolves true on Node 24 (which supports SIMD by default).
  it('SIMD detection bytes validate true on engines that support SIMD', async () => {
    validateSpy.mockRestore?.();
    validateSpy = undefined;
    const fp = await captureFingerprint({ now: () => 1_000 });
    // Node 24 supports SIMD unconditionally; assert true. If this test
    // breaks under a newer Node that disables SIMD by default, replace
    // the assertion with a feature-specific probe, but do not weaken it
    // to `typeof === 'boolean'`.
    expect(fp.wasmFeatures.simd).toBe(true);
  });
});
