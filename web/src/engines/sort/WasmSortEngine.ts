import * as wasm from '../../wasm/sort/wasm_sort';

import type { SortEngine } from './SortEngine';

export class WasmSortEngine implements SortEngine {
  quicksort(input: Int32Array): Int32Array {
    return wasm.quicksort(input);
  }

  mergesort(input: Int32Array): Int32Array {
    return wasm.mergesort(input);
  }

  radixsort(input: Int32Array): Int32Array {
    return wasm.radixsort(input);
  }
}
