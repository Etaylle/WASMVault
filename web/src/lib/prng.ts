/**
 * Mulberry32 — a small, fast, seeded 32-bit PRNG.
 *
 * Same seed produces the same sequence across platforms (pure int32 math +
 * `Math.imul`). Use for reproducible test-data and test-order randomization in
 * WasmVault. NOT cryptographically secure — do not use for security.
 */
export class Mulberry32 {
  #state: number;

  constructor(seed: number) {
    this.#state = seed >>> 0;
  }

  /** Next unsigned 32-bit integer (raw Mulberry32 step). */
  nextU32(): number {
    this.#state = (this.#state + 0x6d2b79f5) | 0;
    let t = this.#state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }

  /** Next float in [0, 1) with 32 bits of resolution. */
  next(): number {
    return this.nextU32() / 0x100000000;
  }

  /**
   * Next integer in [0, maxExclusive). Uses rejection sampling so the output
   * distribution is exactly uniform — no modulo bias. `maxExclusive` must be a
   * positive integer.
   */
  nextInt(maxExclusive: number): number {
    if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
      throw new RangeError('maxExclusive must be a positive integer');
    }
    const threshold = 0x100000000 - (0x100000000 % maxExclusive);
    let x = this.nextU32();
    while (x >= threshold) {
      x = this.nextU32();
    }
    return x % maxExclusive;
  }

  /** n deterministic bytes (little-endian dump of uint32 words). */
  nextBytes(n: number): Uint8Array {
    if (!Number.isInteger(n) || n < 0) {
      throw new RangeError('n must be a non-negative integer');
    }
    const out = new Uint8Array(n);
    let i = 0;
    while (i + 4 <= n) {
      const v = this.nextU32();
      out[i] = v & 0xff;
      out[i + 1] = (v >>> 8) & 0xff;
      out[i + 2] = (v >>> 16) & 0xff;
      out[i + 3] = (v >>> 24) & 0xff;
      i += 4;
    }
    if (i < n) {
      const v = this.nextU32();
      for (let shift = 0; i < n; i++, shift += 8) {
        out[i] = (v >>> shift) & 0xff;
      }
    }
    return out;
  }

  /** n deterministic int32 values (raw reinterpretation of uint32 bits). */
  nextInt32Array(n: number): Int32Array {
    if (!Number.isInteger(n) || n < 0) {
      throw new RangeError('n must be a non-negative integer');
    }
    const out = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      out[i] = this.nextU32() | 0;
    }
    return out;
  }

  /** Fisher–Yates in-place shuffle. Returns the same array for chaining. */
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = this.nextInt(i + 1);
      const tmp = arr[i] as T;
      arr[i] = arr[j] as T;
      arr[j] = tmp;
    }
    return arr;
  }

  /** Fork the internal state without advancing the original. */
  clone(): Mulberry32 {
    const c = new Mulberry32(0);
    c.#state = this.#state;
    return c;
  }

  /** Current raw state — exposed for logging and reproducibility. */
  get state(): number {
    return this.#state;
  }
}
