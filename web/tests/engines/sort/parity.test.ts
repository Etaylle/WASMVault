import { beforeAll, describe, expect, it } from 'vitest';

import { ensureSortWasm } from '../../../src/engines/bootstrap';
import { JsSortEngine } from '../../../src/engines/sort/JsSortEngine';
import type { SortEngine } from '../../../src/engines/sort/SortEngine';
import { WasmSortEngine } from '../../../src/engines/sort/WasmSortEngine';
import { Mulberry32 } from '../../../src/lib/prng';

type Algo = 'quicksort' | 'mergesort' | 'radixsort';
const ALGOS: readonly Algo[] = ['quicksort', 'mergesort', 'radixsort'];

const js: SortEngine = new JsSortEngine();
let wasm: SortEngine;

beforeAll(async () => {
  await ensureSortWasm();
  wasm = new WasmSortEngine();
});

function run(engine: SortEngine, algo: Algo, input: Int32Array): Int32Array {
  switch (algo) {
    case 'quicksort':
      return engine.quicksort(input);
    case 'mergesort':
      return engine.mergesort(input);
    case 'radixsort':
      return engine.radixsort(input);
  }
}

describe.each(ALGOS)('JS/Wasm parity — %s', (algo) => {
  it('random uniform 10 000 elements', () => {
    const input = new Mulberry32(42).nextInt32Array(10_000);
    expect(Array.from(run(wasm, algo, input))).toEqual(Array.from(run(js, algo, input)));
  });

  it('already sorted 1 000 elements', () => {
    const input = new Int32Array(Array.from({ length: 1000 }, (_, i) => i));
    expect(Array.from(run(wasm, algo, input))).toEqual(Array.from(run(js, algo, input)));
  });

  it('reverse sorted 1 000 elements', () => {
    const input = new Int32Array(Array.from({ length: 1000 }, (_, i) => 1000 - i));
    expect(Array.from(run(wasm, algo, input))).toEqual(Array.from(run(js, algo, input)));
  });

  it('few-unique (10 distinct) 1 000 elements', () => {
    const prng = new Mulberry32(7);
    const input = new Int32Array(1000);
    for (let i = 0; i < 1000; i++) input[i] = prng.nextInt(10);
    expect(Array.from(run(wasm, algo, input))).toEqual(Array.from(run(js, algo, input)));
  });

  it('boundary values', () => {
    const input = new Int32Array([0x7fffffff, -0x80000000, 0, -1, 1, 0x7fffffff, -0x80000000]);
    expect(Array.from(run(wasm, algo, input))).toEqual(Array.from(run(js, algo, input)));
  });

  it('all equal', () => {
    const input = new Int32Array(500).fill(-42);
    expect(Array.from(run(wasm, algo, input))).toEqual(Array.from(run(js, algo, input)));
  });
});
