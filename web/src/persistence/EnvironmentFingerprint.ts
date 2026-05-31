import { JsHashEngine } from '../engines/hash/JsHashEngine';
import { measureTimerResolutionNs } from '../instrumentation/TimerCalibration';

import type { StoredEnvironment, WasmFeatures } from './schemas';

// Wasm feature-detection modules. Each is a minimal module that
// validates iff the host supports the feature. Bytes are the canonical
// sequences published by GoogleChromeLabs/wasm-feature-detect (MIT).
// Verified on Node 24 — SIMD returns true; threads/bulkMemory/refTypes
// return false in Node because the host lacks shared memory + data
// segments and validates strictly. In a browser with cross-origin
// isolation each returns true when the engine supports the feature.
// Replacing these bytes silently regresses the environment fingerprint
// — change them only if upstream wasm-feature-detect changes them.
const SIMD_BYTES = /* @__PURE__ */ new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15,
  253, 98, 11,
]);
const THREADS_BYTES = /* @__PURE__ */ new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 5, 4, 1, 3, 1, 1, 10, 11, 1, 9, 0, 65, 0, 254, 16, 2, 0, 26, 11,
]);
const BULK_MEMORY_BYTES = /* @__PURE__ */ new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 5, 3, 1, 0, 1, 10, 14, 1, 12, 0, 65, 0, 65, 0, 65, 0, 252, 10, 0, 0,
  11,
]);
const REFERENCE_TYPES_BYTES = /* @__PURE__ */ new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 1, 111, 0, 3, 2, 1, 0, 10, 4, 1, 2, 0, 11,
]);

const hasher = new JsHashEngine();

export interface FingerprintClock {
  now(): number;
}

const SYSTEM_CLOCK: FingerprintClock = { now: () => Date.now() };

/**
 * Collects the runtime fingerprint (UA, CPU, RAM, screen, Wasm features). The
 * returned `id` is the SHA-256 of the canonicalized fingerprint — two calls
 * on the same host produce the same id, enabling environment dedup.
 */
let cachedTimerResolutionNs: number | null | undefined;

function sessionTimerResolutionNs(): number | null {
  // Measure once per session so two fingerprint captures on the same
  // host are bit-identical — the timer resolution is a property of
  // the host, not of the moment of capture.
  if (cachedTimerResolutionNs === undefined) {
    cachedTimerResolutionNs = measureTimerResolutionNs();
  }
  return cachedTimerResolutionNs;
}

/** Clear the cached timer probe — tests only. */
export function __resetTimerResolutionCacheForTests(): void {
  cachedTimerResolutionNs = undefined;
}

export async function captureFingerprint(
  clock: FingerprintClock = SYSTEM_CLOCK,
): Promise<StoredEnvironment> {
  const withoutId: Omit<StoredEnvironment, 'id'> = {
    capturedAt: clock.now(),
    userAgent: navigator.userAgent,
    platform: readPlatform(),
    cpuCores: navigator.hardwareConcurrency,
    deviceMemoryGB: readDeviceMemory(),
    screenResolution: `${screen.width}x${screen.height}`,
    devicePixelRatio: window.devicePixelRatio,
    wasmFeatures: detectWasmFeatures(),
    crossOriginIsolated: Boolean(globalThis.crossOriginIsolated),
    timerResolutionNs: sessionTimerResolutionNs(),
    contentionCv: null,
    contended: false,
    gcObserverAvailable: detectGcObserver(),
  };
  return { ...withoutId, id: hashCanonical(withoutId) };
}

function detectGcObserver(): boolean {
  const Observer = (
    globalThis as { PerformanceObserver?: { supportedEntryTypes?: readonly string[] } }
  ).PerformanceObserver;
  const types = Observer?.supportedEntryTypes;
  return Array.isArray(types) && types.includes('gc');
}

/**
 * Return a copy of `env` with the session's measured contention
 * reading folded in. The `id` is re-derived from the canonicalized
 * content so two fingerprints with the same probe outcomes still
 * dedup correctly.
 */
export function withContention(
  env: StoredEnvironment,
  reading: { cv: number; contended: boolean } | null,
): StoredEnvironment {
  const contentionCv = reading?.cv ?? null;
  const contended = reading?.contended ?? false;
  const withoutId: Omit<StoredEnvironment, 'id'> = {
    capturedAt: env.capturedAt,
    userAgent: env.userAgent,
    platform: env.platform,
    cpuCores: env.cpuCores,
    deviceMemoryGB: env.deviceMemoryGB,
    screenResolution: env.screenResolution,
    devicePixelRatio: env.devicePixelRatio,
    wasmFeatures: env.wasmFeatures,
    crossOriginIsolated: env.crossOriginIsolated,
    timerResolutionNs: env.timerResolutionNs,
    contentionCv,
    contended,
    gcObserverAvailable: env.gcObserverAvailable,
  };
  return { ...withoutId, id: hashCanonical(withoutId) };
}

function detectWasmFeatures(): WasmFeatures {
  return {
    simd: safeValidate(SIMD_BYTES),
    threads: safeValidate(THREADS_BYTES),
    bulkMemory: safeValidate(BULK_MEMORY_BYTES),
    referenceTypes: safeValidate(REFERENCE_TYPES_BYTES),
  };
}

function safeValidate(bytes: Uint8Array): boolean {
  try {
    // `.slice()` returns an ArrayBuffer-backed view — TS lib.dom's `validate`
    // signature rejects `ArrayBufferLike`-backed typed arrays.
    return WebAssembly.validate(bytes.slice());
  } catch {
    // Some hosts throw on invalid bytes instead of returning false.
    return false;
  }
}

function readPlatform(): string {
  // `navigator.platform` is deprecated but still present on every current
  // engine and the only synchronous source of OS info. Empty on some hosts
  // (including jsdom default); callers should treat empty as "unknown".
  const nav = navigator as Navigator & { platform?: string };
  return nav.platform ?? '';
}

function readDeviceMemory(): number | null {
  const nav = navigator as unknown as { deviceMemory?: number };
  return typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;
}

function hashCanonical(fp: Omit<StoredEnvironment, 'id'>): string {
  const bytes = new TextEncoder().encode(stableStringify(fp));
  return bytesToHex(hasher.sha256(bytes));
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  const pairs = keys.map((k) => `${JSON.stringify(k)}:${stableStringify(record[k])}`);
  return `{${pairs.join(',')}}`;
}

function bytesToHex(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) {
    s += bytes[i]!.toString(16).padStart(2, '0');
  }
  return s;
}
