import { beforeAll, describe, expect, it } from 'vitest';

import { ensureSortWasm } from '../../../src/engines/bootstrap';
import type { SortEngine } from '../../../src/engines/sort/SortEngine';
import { WasmSortEngine } from '../../../src/engines/sort/WasmSortEngine';
import { Mulberry32 } from '../../../src/lib/prng';

type Algo = 'quicksort' | 'mergesort' | 'radixsort';
const ALGOS: readonly Algo[] = ['quicksort', 'mergesort', 'radixsort'];
const STABLE: readonly Algo[] = ['mergesort', 'radixsort'];

function arr(...xs: number[]): Int32Array {
  return new Int32Array(xs);
}

function referenceSort(a: Int32Array): Int32Array {
  return new Int32Array(Array.from(a).sort((x, y) => x - y));
}

function sortWith(engine: SortEngine, algo: Algo, input: Int32Array): Int32Array {
  switch (algo) {
    case 'quicksort':
      return engine.quicksort(input);
    case 'mergesort':
      return engine.mergesort(input);
    case 'radixsort':
      return engine.radixsort(input);
  }
}

let engine: WasmSortEngine;

beforeAll(async () => {
  await ensureSortWasm();
  engine = new WasmSortEngine();
});

describe.each(ALGOS)('WasmSortEngine.%s', (algo) => {
  const run = (input: Int32Array) => sortWith(engine, algo, input);

  it('handles empty input', () => {
    expect(Array.from(run(new Int32Array(0)))).toEqual([]);
  });

  it('handles single element', () => {
    expect(Array.from(run(arr(42)))).toEqual([42]);
  });

  it('sorts random uniform data (n=1000, seed=42)', () => {
    const input = new Mulberry32(42).nextInt32Array(1000);
    expect(Array.from(run(input))).toEqual(Array.from(referenceSort(input)));
  });

  it('sorts already-sorted data', () => {
    const input = new Int32Array(Array.from({ length: 256 }, (_, i) => i));
    expect(Array.from(run(input))).toEqual(Array.from(input));
  });

  it('sorts reverse-sorted data', () => {
    const input = new Int32Array(Array.from({ length: 256 }, (_, i) => 256 - i));
    expect(Array.from(run(input))).toEqual(Array.from(referenceSort(input)));
  });

  it('sorts few-unique data (10 distinct, n=500)', () => {
    const prng = new Mulberry32(7);
    const input = new Int32Array(500);
    for (let i = 0; i < 500; i++) input[i] = prng.nextInt(10);
    expect(Array.from(run(input))).toEqual(Array.from(referenceSort(input)));
  });

  it('handles negative values', () => {
    const input = new Mulberry32(55).nextInt32Array(500);
    expect(Array.from(run(input))).toEqual(Array.from(referenceSort(input)));
  });

  it('handles INT32_MIN and INT32_MAX at boundaries', () => {
    const input = arr(0x7fffffff, -0x80000000, 0, -1, 1, 0x7fffffff, -0x80000000, 42);
    expect(Array.from(run(input))).toEqual(Array.from(referenceSort(input)));
  });

  it('handles all-equal input', () => {
    const input = new Int32Array(300).fill(42);
    expect(Array.from(run(input))).toEqual(Array.from(input));
  });

  it('does not mutate the input', () => {
    const input = new Mulberry32(99).nextInt32Array(200);
    const snapshot = new Int32Array(input);
    run(input);
    expect(Array.from(input)).toEqual(Array.from(snapshot));
  });

  it('is deterministic (three runs equal)', () => {
    const input = new Mulberry32(77).nextInt32Array(500);
    const a = run(input);
    const b = run(input);
    const c = run(input);
    expect(Array.from(b)).toEqual(Array.from(a));
    expect(Array.from(c)).toEqual(Array.from(a));
  });
});

describe.each(STABLE)('Wasm %s is stable', (algo) => {
  it('preserves relative order of equal keys', () => {
    const keys = [3, 1, 2, 3, 1, 2, 1, 3, 2, 1];
    const encoded = new Int32Array(keys.map((k, i) => (k << 16) | i));
    const sorted = sortWith(engine, algo, encoded);
    const pairs = Array.from(sorted).map((v) => ({ key: v >>> 16, idx: v & 0xffff }));
    for (let i = 1; i < pairs.length; i++) {
      expect(pairs[i]!.key).toBeGreaterThanOrEqual(pairs[i - 1]!.key);
      if (pairs[i]!.key === pairs[i - 1]!.key) {
        expect(pairs[i]!.idx).toBeGreaterThan(pairs[i - 1]!.idx);
      }
    }
  });
});
