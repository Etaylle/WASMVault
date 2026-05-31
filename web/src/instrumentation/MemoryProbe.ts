/**
 * Heap readings around a single measurement. JS-heap fields are `null` when
 * the host lacks `performance.memory` (non-Chromium / jsdom); the Wasm-memory
 * fields are `null` when the engine under test is JS-side or when no probe
 * callback was supplied (Phase 16 — dual memory capture). Callers must
 * treat `null` as "unknown", not zero.
 */
export interface HeapReading {
  /** JS heap before the run, in bytes. Chromium `usedJSHeapSize`. */
  heapBefore: number | null;
  /** JS heap after the run, in bytes. */
  heapAfter: number | null;
  /** Peak JS heap observed during the run (1 ms sampling). */
  peakHeap: number | null;
  /**
   * Total Wasm linear-memory size at the end of `transferOut`, in bytes.
   * The Wasm allocator never shrinks linear memory within a worker, so this
   * is a monotonic high-water mark within one configuration's measurement
   * loop. `null` for JS-side configurations.
   */
  wasmMemoryBytes: number | null;
  /**
   * Wasm linear memory growth (bytes) during this single measurement — the
   * `transferOut`-time memory size minus the `transferIn`-time memory
   * size. A steady value of 0 across iterations indicates a recycled
   * allocation pool; a positive value is a per-iteration leak in the
   * binding glue. `null` for JS-side configurations.
   */
  wasmMemoryGrowth: number | null;
}

/**
 * Samples `performance.memory.usedJSHeapSize` at 1 ms intervals during a
 * measurement. Use once per op: `start()` immediately before, `stop()`
 * immediately after.
 *
 * Notes
 * - Chromium reports `usedJSHeapSize` in ~1 MB buckets and may cap updates
 *   at 20 s resolution when `crossOriginIsolated` is false. Treat `peakHeap`
 *   as approximate.
 * - In a Web Worker, `performance.memory` reports the *worker's own* heap,
 *   which is what we want for isolated per-configuration measurements.
 */
export class MemoryProbe {
  private interval: ReturnType<typeof setInterval> | null = null;
  private peak: number | null = null;
  private before: number | null = null;
  private wasmBefore: number | null = null;
  private wasmSize: (() => number) | null = null;
  private running = false;

  /**
   * Begin sampling. When `wasmMemorySize` is provided, its value at
   * `start()` is retained so the matching `stop()` can compute
   * `wasmMemoryGrowth` (Phase 16).
   */
  start(wasmMemorySize?: () => number): void {
    if (this.running) {
      throw new Error('MemoryProbe: start() called while already running');
    }
    this.running = true;
    const sample = readUsedHeap();
    this.before = sample;
    this.peak = sample;
    this.wasmSize = wasmMemorySize ?? null;
    this.wasmBefore = wasmMemorySize ? wasmMemorySize() : null;
    if (sample !== null) {
      this.interval = setInterval(() => {
        const s = readUsedHeap();
        if (s !== null && (this.peak === null || s > this.peak)) {
          this.peak = s;
        }
      }, 1);
    }
  }

  stop(): HeapReading {
    if (!this.running) {
      throw new Error('MemoryProbe: stop() called without start()');
    }
    this.running = false;
    if (this.interval !== null) {
      clearInterval(this.interval);
      this.interval = null;
    }
    const after = readUsedHeap();
    if (after !== null && (this.peak === null || after > this.peak)) {
      this.peak = after;
    }
    const wasmAfter = this.wasmSize ? this.wasmSize() : null;
    const wasmGrowth =
      this.wasmBefore !== null && wasmAfter !== null ? wasmAfter - this.wasmBefore : null;
    const reading: HeapReading = {
      heapBefore: this.before,
      heapAfter: after,
      peakHeap: this.peak,
      wasmMemoryBytes: wasmAfter,
      wasmMemoryGrowth: wasmGrowth,
    };
    this.before = null;
    this.peak = null;
    this.wasmBefore = null;
    this.wasmSize = null;
    return reading;
  }
}

function readUsedHeap(): number | null {
  const perf = performance as unknown as { memory?: { usedJSHeapSize?: unknown } };
  const size = perf.memory?.usedJSHeapSize;
  return typeof size === 'number' ? size : null;
}
