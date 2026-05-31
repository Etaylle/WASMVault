import type { NumericalEngine } from './NumericalEngine';

/**
 * JavaScript reference implementation of the numerical engine.
 * Pure TypeScript, no external libraries, no hand-vectorisation —
 * by construction the closest possible mirror of the Rust `ijk`
 * matmul kernel in `crates/wasm-numerical/src/matmul.rs`.
 */
export class JsNumericalEngine implements NumericalEngine {
  matrixMultiply(a: Float64Array, b: Float64Array, n: number): Float64Array {
    const expected = n * n;
    if (a.length !== expected) {
      throw new RangeError(`a.length (${a.length}) must equal n*n (${expected})`);
    }
    if (b.length !== expected) {
      throw new RangeError(`b.length (${b.length}) must equal n*n (${expected})`);
    }
    const c = new Float64Array(expected);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        let sum = 0;
        const iRow = i * n;
        for (let k = 0; k < n; k++) {
          sum += a[iRow + k]! * b[k * n + j]!;
        }
        c[iRow + j] = sum;
      }
    }
    return c;
  }
}
