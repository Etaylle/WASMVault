import { beforeAll, describe, expect, it } from 'vitest';

import { ensureNumericalWasm } from '../../../src/engines/bootstrap';
import { JsNumericalEngine } from '../../../src/engines/numerical/JsNumericalEngine';
import type { NumericalEngine } from '../../../src/engines/numerical/NumericalEngine';
import { WasmNumericalEngine } from '../../../src/engines/numerical/WasmNumericalEngine';
import { Mulberry32 } from '../../../src/lib/prng';

const js: NumericalEngine = new JsNumericalEngine();
let wasm: NumericalEngine;

beforeAll(async () => {
  await ensureNumericalWasm();
  wasm = new WasmNumericalEngine();
});

function randomMatrix(n: number, seed: number): Float64Array {
  const rng = new Mulberry32(seed);
  const out = new Float64Array(n * n);
  for (let i = 0; i < out.length; i++) out[i] = rng.next() * 2 - 1;
  return out;
}

function maxAbsDiff(a: Float64Array, b: Float64Array): number {
  let m = 0;
  for (let i = 0; i < a.length; i++) {
    m = Math.max(m, Math.abs(a[i]! - b[i]!));
  }
  return m;
}

describe('JS/Wasm parity — matrixMultiply', () => {
  it.each([4, 8, 32, 64])('random f64 matrices n=%i match bit-identically', (n) => {
    const a = randomMatrix(n, 100 + n);
    const b = randomMatrix(n, 200 + n);
    const jsOut = js.matrixMultiply(a, b, n);
    const wasmOut = wasm.matrixMultiply(a, b, n);
    // The naïve ijk kernel has identical rounding order in both
    // engines (no FMA on wasm32-unknown-unknown); we assert
    // byte-identity, not just tolerance-within.
    expect(Array.from(wasmOut)).toEqual(Array.from(jsOut));
  });

  it('agrees on identity × random (n=16)', () => {
    const n = 16;
    const identity = new Float64Array(n * n);
    for (let i = 0; i < n; i++) identity[i * n + i] = 1;
    const a = randomMatrix(n, 42);
    const jsOut = js.matrixMultiply(identity, a, n);
    const wasmOut = wasm.matrixMultiply(identity, a, n);
    expect(maxAbsDiff(jsOut, wasmOut)).toBe(0);
    // and both must equal the original a.
    expect(Array.from(jsOut)).toEqual(Array.from(a));
  });

  it('both produce the same known 3×3 textbook product', () => {
    const m = new Float64Array([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const expected = [30, 36, 42, 66, 81, 96, 102, 126, 150];
    expect(Array.from(js.matrixMultiply(m, m, 3))).toEqual(expected);
    expect(Array.from(wasm.matrixMultiply(m, m, 3))).toEqual(expected);
  });
});
