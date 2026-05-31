/**
 * Typed facades around the `InitOutput` objects that `wasm-pack`'s generated
 * `init()` returns. We expose `memory`, the canonical `malloc`/`free` entry
 * points, and the raw exported functions so the instrumentation layer can
 * drive the three phases (transferIn / compute / transferOut) itself.
 */

/** Result tuple for raw exports that return `Result<T, JsError>`. */
export type ResultTuple = readonly [
  retPtr: number,
  retLen: number,
  errPtr: number,
  errFlag: number,
];

/** Result tuple for raw exports that return `Vec<T>` / `Clamped<Vec<T>>` without error. */
export type VecTuple = readonly [ptr: number, len: number];

type Alloc = (size: number, align: number) => number;
type Free = (ptr: number, size: number, align: number) => void;

export interface ImageWasmModule {
  memory: WebAssembly.Memory;
  malloc: Alloc;
  free: Free;
  raw: {
    grayscale: (ptr: number, len: number, width: number, height: number) => ResultTuple;
    gaussian_blur: (
      ptr: number,
      len: number,
      width: number,
      height: number,
      radius: number,
    ) => ResultTuple;
    otsu_threshold: (ptr: number, len: number, width: number, height: number) => ResultTuple;
  };
}

export interface SortWasmModule {
  memory: WebAssembly.Memory;
  malloc: Alloc;
  free: Free;
  raw: {
    quicksort: (ptr: number, lenElements: number) => VecTuple;
    mergesort: (ptr: number, lenElements: number) => VecTuple;
    radixsort: (ptr: number, lenElements: number) => VecTuple;
  };
}

export interface CryptoWasmModule {
  memory: WebAssembly.Memory;
  malloc: Alloc;
  free: Free;
  raw: {
    sha256: (ptr: number, len: number) => VecTuple;
    sha512: (ptr: number, len: number) => VecTuple;
    blake3: (ptr: number, len: number) => VecTuple;
  };
}

export interface NumericalWasmModule {
  memory: WebAssembly.Memory;
  malloc: Alloc;
  free: Free;
  raw: {
    /**
     * `matrix_multiply(aPtr, aLen, bPtr, bLen, n)` where lengths are
     * counted in `f64` elements. Returns `[outPtr, outLen]` of the
     * product matrix, also in element units.
     */
    matrix_multiply: (
      aPtr: number,
      aLen: number,
      bPtr: number,
      bLen: number,
      n: number,
    ) => VecTuple;
  };
}
