import { MemoryProbe, type HeapReading } from './MemoryProbe';
import { PhaseTimer } from './PhaseTimer';

export interface PhaseTimings {
  /** Milliseconds spent copying input into Wasm memory. 0 for JS-side ops. */
  transferInMs: number;
  /** Milliseconds spent inside the compute step. */
  computeMs: number;
  /** Milliseconds spent copying output back from Wasm memory. 0 for JS-side ops. */
  transferOutMs: number;
}

export interface MeasuredRun<T> {
  output: T;
  timings: PhaseTimings;
  heap: HeapReading;
}

/** Single-phase operation — JS engines, where the whole call is compute. */
export interface UnphasedOp<T> {
  compute: () => T;
}

/** Three-phase operation — Wasm engines, with explicit transfer-in / transfer-out boundaries. */
export interface PhasedOp<I, M, T> {
  transferIn: () => I;
  compute: (handle: I) => M;
  transferOut: (result: M) => T;
  /**
   * Phase 16 — optional callback reporting the Wasm linear-memory size in
   * bytes (`module.memory.buffer.byteLength`). Probed at `start()` and
   * `stop()` of the `MemoryProbe` so `HeapReading.wasmMemoryBytes` and
   * `wasmMemoryGrowth` get populated.
   */
  wasmMemorySize?: () => number;
}

export function measureWithPhases<T>(op: UnphasedOp<T>): MeasuredRun<T>;
export function measureWithPhases<I, M, T>(op: PhasedOp<I, M, T>): MeasuredRun<T>;
export function measureWithPhases(
  op: UnphasedOp<unknown> | PhasedOp<unknown, unknown, unknown>,
): MeasuredRun<unknown> {
  const timer = new PhaseTimer();
  const probe = new MemoryProbe();

  if ('transferIn' in op) {
    probe.start(op.wasmMemorySize);
    timer.mark();
    const handle = op.transferIn();
    timer.mark();
    const computed = op.compute(handle);
    timer.mark();
    const output = op.transferOut(computed);
    timer.mark();
    const heap = probe.stop();
    const [transferInMs = 0, computeMs = 0, transferOutMs = 0] = timer.durations();
    return {
      output,
      timings: { transferInMs, computeMs, transferOutMs },
      heap,
    };
  }

  probe.start();
  timer.mark();
  const output = op.compute();
  timer.mark();
  const heap = probe.stop();
  const [computeMs = 0] = timer.durations();
  return {
    output,
    timings: { transferInMs: 0, computeMs, transferOutMs: 0 },
    heap,
  };
}
