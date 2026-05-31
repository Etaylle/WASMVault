import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { MemoryProbe } from '../../src/instrumentation/MemoryProbe';

describe('MemoryProbe', () => {
  describe('without performance.memory (jsdom baseline)', () => {
    it('returns all-null readings', () => {
      const probe = new MemoryProbe();
      probe.start();
      const reading = probe.stop();
      expect(reading).toEqual({
        heapBefore: null,
        heapAfter: null,
        peakHeap: null,
        wasmMemoryBytes: null,
        wasmMemoryGrowth: null,
      });
    });

    it('throws on double start()', () => {
      const probe = new MemoryProbe();
      probe.start();
      expect(() => probe.start()).toThrow();
      probe.stop();
    });

    it('throws on stop() without start()', () => {
      const probe = new MemoryProbe();
      expect(() => probe.stop()).toThrow();
    });

    it('is reusable after stop()', () => {
      const probe = new MemoryProbe();
      probe.start();
      probe.stop();
      probe.start();
      probe.stop();
    });
  });

  describe('with synthetic performance.memory', () => {
    let cleanup: (() => void) | null = null;

    beforeEach(() => {
      let value = 1_000_000;
      const memory = {
        get usedJSHeapSize(): number {
          value += 500_000;
          return value;
        },
      };
      const originalDescriptor = Object.getOwnPropertyDescriptor(performance, 'memory');
      Object.defineProperty(performance, 'memory', { configurable: true, get: () => memory });
      cleanup = () => {
        if (originalDescriptor) {
          Object.defineProperty(performance, 'memory', originalDescriptor);
        } else {
          // @ts-expect-error — intentionally removing the mock
          delete performance.memory;
        }
      };
    });

    afterEach(() => {
      cleanup?.();
      cleanup = null;
    });

    it('captures before/after/peak when performance.memory is available', () => {
      const probe = new MemoryProbe();
      probe.start();
      // spin briefly so the 1ms interval can fire at least once
      const until = performance.now() + 3;
      while (performance.now() < until) {
        /* burn */
      }
      const reading = probe.stop();
      expect(reading.heapBefore).toBeGreaterThan(0);
      expect(reading.heapAfter).toBeGreaterThan(0);
      expect(reading.peakHeap).toBeGreaterThan(0);
      // Peak must be >= both endpoints by definition.
      expect(reading.peakHeap!).toBeGreaterThanOrEqual(reading.heapBefore!);
      expect(reading.peakHeap!).toBeGreaterThanOrEqual(reading.heapAfter!);
      // Wasm-memory probe was not supplied → both fields must be null.
      expect(reading.wasmMemoryBytes).toBeNull();
      expect(reading.wasmMemoryGrowth).toBeNull();
    });

    it('captures Wasm memory before + growth when a probe callback is supplied', () => {
      const probe = new MemoryProbe();
      let wasmBytes = 65_536;
      probe.start(() => wasmBytes);
      wasmBytes += 131_072;
      const reading = probe.stop();
      expect(reading.wasmMemoryBytes).toBe(65_536 + 131_072);
      expect(reading.wasmMemoryGrowth).toBe(131_072);
    });
  });
});
