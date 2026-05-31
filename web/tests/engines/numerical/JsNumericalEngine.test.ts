import { describe, expect, it } from 'vitest';

import { JsNumericalEngine } from '../../../src/engines/numerical/JsNumericalEngine';

describe('JsNumericalEngine.matrixMultiply', () => {
  const engine = new JsNumericalEngine();

  it('A × I = A for a 4×4 matrix', () => {
    const n = 4;
    const a = new Float64Array(n * n);
    for (let i = 0; i < n * n; i++) a[i] = i * 0.5 - 3.0;
    const identity = new Float64Array(n * n);
    for (let i = 0; i < n; i++) identity[i * n + i] = 1;
    const out = engine.matrixMultiply(a, identity, n);
    expect(Array.from(out)).toEqual(Array.from(a));
  });

  it('0 × A = 0 for any A', () => {
    const n = 3;
    const zeros = new Float64Array(n * n);
    const a = new Float64Array([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const out = engine.matrixMultiply(zeros, a, n);
    for (const v of out) expect(v).toBe(0);
  });

  it('2×2 known product', () => {
    const a = new Float64Array([1, 2, 3, 4]);
    const b = new Float64Array([5, 6, 7, 8]);
    const out = engine.matrixMultiply(a, b, 2);
    expect(Array.from(out)).toEqual([19, 22, 43, 50]);
  });

  it('3×3 known product', () => {
    const a = new Float64Array([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const out = engine.matrixMultiply(a, a, 3);
    expect(Array.from(out)).toEqual([30, 36, 42, 66, 81, 96, 102, 126, 150]);
  });

  it('rotation × transposed rotation = identity (within fp noise)', () => {
    const theta = 0.7;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    const rot = new Float64Array([c, -s, s, c]);
    const rotT = new Float64Array([c, s, -s, c]);
    const out = engine.matrixMultiply(rot, rotT, 2);
    const eps = 1e-15;
    expect(Math.abs(out[0]! - 1)).toBeLessThan(eps);
    expect(Math.abs(out[1]!)).toBeLessThan(eps);
    expect(Math.abs(out[2]!)).toBeLessThan(eps);
    expect(Math.abs(out[3]! - 1)).toBeLessThan(eps);
  });

  it('does not mutate input arrays', () => {
    const a = new Float64Array([1, 2, 3, 4]);
    const b = new Float64Array([5, 6, 7, 8]);
    const aCopy = new Float64Array(a);
    const bCopy = new Float64Array(b);
    engine.matrixMultiply(a, b, 2);
    expect(Array.from(a)).toEqual(Array.from(aCopy));
    expect(Array.from(b)).toEqual(Array.from(bCopy));
  });

  it('throws when a.length is inconsistent with n*n', () => {
    const a = new Float64Array(3);
    const b = new Float64Array(4);
    expect(() => engine.matrixMultiply(a, b, 2)).toThrow(/a\.length/);
  });

  it('throws when b.length is inconsistent with n*n', () => {
    const a = new Float64Array(4);
    const b = new Float64Array(3);
    expect(() => engine.matrixMultiply(a, b, 2)).toThrow(/b\.length/);
  });

  it('handles n=1 scalar product', () => {
    const out = engine.matrixMultiply(new Float64Array([3]), new Float64Array([7]), 1);
    expect(Array.from(out)).toEqual([21]);
  });
});
