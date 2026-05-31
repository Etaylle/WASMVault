import { ensureNumericalWasm, getNumericalModule } from '../bootstrap';

import type { NumericalEngine } from './NumericalEngine';

/**
 * Wasm wrapper for the numerical engine. Mirrors the
 * `WasmSortEngine` / `WasmHashEngine` pattern: allocate Wasm
 * linear memory, copy input in, call the raw export, copy result
 * back, free the allocations. Used by the file-manager surface;
 * the benchmark dispatcher in `realEngineDispatch.ts` inlines the
 * same steps so it can time the three phases separately.
 */
export class WasmNumericalEngine implements NumericalEngine {
  async ensureReady(): Promise<void> {
    await ensureNumericalWasm();
  }

  matrixMultiply(a: Float64Array, b: Float64Array, n: number): Float64Array {
    const module = getNumericalModule();
    const elementBytes = 8;
    const aPtr = module.malloc(a.length * elementBytes, elementBytes);
    new Float64Array(module.memory.buffer, aPtr, a.length).set(a);
    const bPtr = module.malloc(b.length * elementBytes, elementBytes);
    new Float64Array(module.memory.buffer, bPtr, b.length).set(b);
    const [outPtr, outLen] = module.raw.matrix_multiply(aPtr, a.length, bPtr, b.length, n);
    // Slice() copies into a fresh JS-owned ArrayBuffer before the
    // Wasm memory can grow underneath us. We do NOT free the input
    // buffers: the raw shim invokes `Vec::from_raw_parts` on them
    // internally, so Rust owns the drop; a double-free traps the
    // module. This matches wasm-bindgen's own generated wrapper.
    const view = new Float64Array(module.memory.buffer, outPtr, outLen);
    const result = new Float64Array(view);
    module.free(outPtr, outLen * elementBytes, elementBytes);
    return result;
  }
}
