/**
 * Stopwatch backed by `performance.now()`. Produces monotonic marks so that
 * phase durations can be reconstructed after the measurement completes.
 *
 * Resolution of `performance.now()` is 5 µs when the document is
 * `crossOriginIsolated` and 100 µs otherwise (see `vite.config.ts` — we set
 * COOP/COEP headers in dev/preview to unlock the tighter bound).
 */
export class PhaseTimer {
  private readonly marks: number[] = [];

  mark(): void {
    this.marks.push(performance.now());
  }

  reset(): void {
    this.marks.length = 0;
  }

  count(): number {
    return this.marks.length;
  }

  /** Time deltas between consecutive marks (length = marks - 1). */
  durations(): number[] {
    const out: number[] = [];
    for (let i = 1; i < this.marks.length; i++) {
      out.push(this.marks[i]! - this.marks[i - 1]!);
    }
    return out;
  }

  between(fromIdx: number, toIdx: number): number {
    const a = this.marks[fromIdx];
    const b = this.marks[toIdx];
    if (a === undefined || b === undefined) {
      throw new RangeError(`PhaseTimer: mark index out of range (${fromIdx}, ${toIdx})`);
    }
    return b - a;
  }

  /** Elapsed time between the first and last mark; 0 if fewer than two. */
  get totalMs(): number {
    if (this.marks.length < 2) return 0;
    return this.marks[this.marks.length - 1]! - this.marks[0]!;
  }
}
