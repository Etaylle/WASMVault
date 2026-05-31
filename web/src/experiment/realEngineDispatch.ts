import {
  ensureCryptoWasm,
  ensureImageWasm,
  ensureNumericalWasm,
  ensureSortWasm,
  getCryptoModule,
  getImageModule,
  getNumericalModule,
  getSortModule,
} from '../engines/bootstrap';
import { JsHashEngine } from '../engines/hash/JsHashEngine';
import type { GaussianRadius, RGBAImage } from '../engines/image/ImageEngine';
import { JsImageEngine } from '../engines/image/JsImageEngine';
import { JsNumericalEngine } from '../engines/numerical/JsNumericalEngine';
import { JsSortEngine } from '../engines/sort/JsSortEngine';
import { measureWithPhases, type MeasuredRun } from '../instrumentation';
import type {
  CryptoWasmModule,
  ImageWasmModule,
  SortWasmModule,
} from '../instrumentation/WasmModuleHandle';
import { Mulberry32 } from '../lib/prng';

import type { TestConfig } from './TestMatrix';

const jsImage = new JsImageEngine();
const jsSort = new JsSortEngine();
const jsHash = new JsHashEngine();
const jsNumerical = new JsNumericalEngine();

/** Ensure the Wasm module backing this config's engine is initialized. No-op for JS configs. */
export async function ensureWasmForConfig(config: TestConfig): Promise<void> {
  if (config.engine !== 'wasm') return;
  switch (config.category) {
    case 'image':
      await ensureImageWasm();
      break;
    case 'sort':
      await ensureSortWasm();
      break;
    case 'hash':
      await ensureCryptoWasm();
      break;
    case 'numerical':
      await ensureNumericalWasm();
      break;
  }
}

/** Deterministic input generation — seed + variant drive the bytes. */
export function generateInput(config: TestConfig): unknown {
  switch (config.category) {
    case 'sort':
      return generateSortInput(config);
    case 'hash':
      return generateHashInput(config);
    case 'image':
      return generateImageInput(config);
    case 'numerical':
      return generateNumericalInput(config);
  }
}

function generateSortInput(config: TestConfig): Int32Array {
  const n = config.size;
  const rng = new Mulberry32(config.seed);
  switch (config.variant) {
    case 'alreadySorted':
      return new Int32Array(Array.from({ length: n }, (_, i) => i));
    case 'reverseSorted':
      return new Int32Array(Array.from({ length: n }, (_, i) => n - 1 - i));
    case 'fewUnique': {
      const out = new Int32Array(n);
      for (let i = 0; i < n; i++) out[i] = rng.nextInt(10);
      return out;
    }
    case 'almostSorted': {
      const out = new Int32Array(Array.from({ length: n }, (_, i) => i));
      const swaps = Math.floor(n * 0.05);
      for (let k = 0; k < swaps; k++) {
        const i = rng.nextInt(n);
        const j = rng.nextInt(n);
        const tmp = out[i]!;
        out[i] = out[j]!;
        out[j] = tmp;
      }
      return out;
    }
    case 'random':
    default:
      return rng.nextInt32Array(n);
  }
}

function generateHashInput(config: TestConfig): Uint8Array {
  switch (config.variant) {
    case 'allZero':
      return new Uint8Array(config.size);
    case 'repeating': {
      const out = new Uint8Array(config.size);
      for (let i = 0; i < config.size; i++) out[i] = i & 0xff;
      return out;
    }
    case 'random':
    default:
      return new Mulberry32(config.seed).nextBytes(config.size);
  }
}

function generateImageInput(config: TestConfig): RGBAImage {
  const width = numericParam(config, 'width', 64);
  const height = numericParam(config, 'height', 64);
  const total = width * height * 4;
  const data = new Uint8ClampedArray(total);
  switch (config.variant) {
    case 'solid_color': {
      const rng = new Mulberry32(config.seed);
      const r = rng.nextInt(256);
      const g = rng.nextInt(256);
      const b = rng.nextInt(256);
      for (let i = 0; i < total; i += 4) {
        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
        data[i + 3] = 255;
      }
      return { width, height, data };
    }
    case 'gradient': {
      const wMax = Math.max(1, width - 1);
      const hMax = Math.max(1, height - 1);
      const dMax = Math.max(1, width + height - 2);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const idx = (y * width + x) * 4;
          data[idx] = Math.round((x * 255) / wMax);
          data[idx + 1] = Math.round((y * 255) / hMax);
          data[idx + 2] = Math.round(((x + y) * 255) / dMax);
          data[idx + 3] = 255;
        }
      }
      return { width, height, data };
    }
    case 'random_noise':
    default: {
      const bytes = new Mulberry32(config.seed).nextBytes(total);
      data.set(bytes);
      return { width, height, data };
    }
  }
}

interface NumericalInput {
  readonly a: Float64Array;
  readonly b: Float64Array;
  readonly n: number;
}

function generateNumericalInput(config: TestConfig): NumericalInput {
  const n = config.size;
  const rng = new Mulberry32(config.seed);
  const total = n * n;
  const a = new Float64Array(total);
  const b = new Float64Array(total);
  switch (config.variant) {
    case 'random':
    default:
      // f64 in [-1, 1) with 32 bits of resolution — same PRNG as
      // every other category for reproducibility.
      for (let i = 0; i < total; i++) a[i] = rng.next() * 2 - 1;
      for (let i = 0; i < total; i++) b[i] = rng.next() * 2 - 1;
      return { a, b, n };
  }
}

/** Measure one engine invocation and return its output as bytes for hashing/parity. */
export function executeConfig(config: TestConfig, input: unknown): MeasuredRun<Uint8Array> {
  switch (config.category) {
    case 'hash':
      return runHash(config, input as Uint8Array);
    case 'sort':
      return runSort(config, input as Int32Array);
    case 'image':
      return runImage(config, input as RGBAImage);
    case 'numerical':
      return runNumerical(config, input as NumericalInput);
  }
}

/* ------------------- hash ------------------- */

function runHash(config: TestConfig, input: Uint8Array): MeasuredRun<Uint8Array> {
  if (config.engine === 'js') {
    const fn = jsHashMethod(config.algorithm);
    return measureWithPhases({ compute: () => fn(input) });
  }
  const module = getCryptoModule();
  const raw = hashRaw(module, config.algorithm);
  interface HashHandle {
    inputPtr: number;
    inputLen: number;
  }
  interface HashComputed {
    outPtr: number;
    outLen: number;
  }
  return measureWithPhases<HashHandle, HashComputed, Uint8Array>({
    transferIn: (): HashHandle => {
      const inputPtr = module.malloc(input.length, 1);
      new Uint8Array(module.memory.buffer, inputPtr, input.length).set(input);
      return { inputPtr, inputLen: input.length };
    },
    compute: ({ inputPtr, inputLen }): HashComputed => {
      const [outPtr, outLen] = raw(inputPtr, inputLen);
      return { outPtr, outLen };
    },
    transferOut: ({ outPtr, outLen }): Uint8Array => {
      // Re-create view — the raw call may have grown linear memory.
      const bytes = new Uint8Array(module.memory.buffer, outPtr, outLen).slice();
      module.free(outPtr, outLen, 1);
      return bytes;
    },
    wasmMemorySize: () => module.memory.buffer.byteLength,
  });
}

function jsHashMethod(algo: string): (input: Uint8Array) => Uint8Array {
  switch (algo) {
    case 'sha256':
      return (input) => jsHash.sha256(input);
    case 'sha512':
      return (input) => jsHash.sha512(input);
    case 'blake3':
      return (input) => jsHash.blake3(input);
    default:
      throw new Error(`unknown hash algorithm: ${algo}`);
  }
}

function hashRaw(
  module: CryptoWasmModule,
  algo: string,
): (ptr: number, len: number) => readonly [number, number] {
  switch (algo) {
    case 'sha256':
      return module.raw.sha256;
    case 'sha512':
      return module.raw.sha512;
    case 'blake3':
      return module.raw.blake3;
    default:
      throw new Error(`unknown hash algorithm: ${algo}`);
  }
}

/* ------------------- sort ------------------- */

function runSort(config: TestConfig, input: Int32Array): MeasuredRun<Uint8Array> {
  if (config.engine === 'js') {
    const fn = jsSortMethod(config.algorithm);
    return measureWithPhases({
      compute: () => int32ArrayToBytes(fn(input)),
    });
  }
  const module = getSortModule();
  const raw = sortRaw(module, config.algorithm);
  interface SortHandle {
    inputPtr: number;
    lenElements: number;
  }
  interface SortComputed {
    outPtr: number;
    outLenElements: number;
  }
  return measureWithPhases<SortHandle, SortComputed, Uint8Array>({
    transferIn: (): SortHandle => {
      const byteLen = input.length * 4;
      const inputPtr = module.malloc(byteLen, 4);
      new Int32Array(module.memory.buffer, inputPtr, input.length).set(input);
      return { inputPtr, lenElements: input.length };
    },
    compute: ({ inputPtr, lenElements }): SortComputed => {
      const [outPtr, outLenElements] = raw(inputPtr, lenElements);
      return { outPtr, outLenElements };
    },
    transferOut: ({ outPtr, outLenElements }): Uint8Array => {
      const view = new Int32Array(module.memory.buffer, outPtr, outLenElements);
      const copy = new Int32Array(view).slice();
      module.free(outPtr, outLenElements * 4, 4);
      return int32ArrayToBytes(copy);
    },
    wasmMemorySize: () => module.memory.buffer.byteLength,
  });
}

function jsSortMethod(algo: string): (input: Int32Array) => Int32Array {
  switch (algo) {
    case 'quicksort':
      return (input) => jsSort.quicksort(input);
    case 'mergesort':
      return (input) => jsSort.mergesort(input);
    case 'radixsort':
      return (input) => jsSort.radixsort(input);
    default:
      throw new Error(`unknown sort algorithm: ${algo}`);
  }
}

function sortRaw(
  module: SortWasmModule,
  algo: string,
): (ptr: number, lenElements: number) => readonly [number, number] {
  switch (algo) {
    case 'quicksort':
      return module.raw.quicksort;
    case 'mergesort':
      return module.raw.mergesort;
    case 'radixsort':
      return module.raw.radixsort;
    default:
      throw new Error(`unknown sort algorithm: ${algo}`);
  }
}

function int32ArrayToBytes(arr: Int32Array): Uint8Array {
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength).slice();
}

/* ------------------- image ------------------- */

function runImage(config: TestConfig, input: RGBAImage): MeasuredRun<Uint8Array> {
  if (config.engine === 'js') {
    const fn = jsImageMethod(config, jsImage);
    return measureWithPhases({
      compute: () => new Uint8Array(fn(input).data),
    });
  }
  const module = getImageModule();
  interface ImageHandle {
    inputPtr: number;
    inputLen: number;
  }
  interface ImageComputed {
    outPtr: number;
    outLen: number;
  }
  return measureWithPhases<ImageHandle, ImageComputed, Uint8Array>({
    transferIn: (): ImageHandle => {
      const inputPtr = module.malloc(input.data.length, 1);
      new Uint8ClampedArray(module.memory.buffer, inputPtr, input.data.length).set(input.data);
      return { inputPtr, inputLen: input.data.length };
    },
    compute: ({ inputPtr, inputLen }): ImageComputed => {
      return invokeImageRaw(config, module, inputPtr, inputLen, input.width, input.height);
    },
    transferOut: ({ outPtr, outLen }): Uint8Array => {
      const view = new Uint8ClampedArray(module.memory.buffer, outPtr, outLen);
      const bytes = new Uint8Array(view).slice();
      module.free(outPtr, outLen, 1);
      return bytes;
    },
    wasmMemorySize: () => module.memory.buffer.byteLength,
  });
}

function jsImageMethod(config: TestConfig, engine: JsImageEngine): (input: RGBAImage) => RGBAImage {
  switch (config.algorithm) {
    case 'grayscale':
      return (input) => engine.grayscale(input);
    case 'otsuThreshold':
      return (input) => engine.otsuThreshold(input);
    case 'gaussianBlur': {
      const radius = numericParam(config, 'radius', 3) as GaussianRadius;
      return (input) => engine.gaussianBlur(input, radius);
    }
    default:
      throw new Error(`unknown image algorithm: ${config.algorithm}`);
  }
}

function invokeImageRaw(
  config: TestConfig,
  module: ImageWasmModule,
  inputPtr: number,
  inputLen: number,
  width: number,
  height: number,
): { outPtr: number; outLen: number } {
  let ret: readonly [number, number, number, number];
  switch (config.algorithm) {
    case 'grayscale':
      ret = module.raw.grayscale(inputPtr, inputLen, width, height);
      break;
    case 'otsuThreshold':
      ret = module.raw.otsu_threshold(inputPtr, inputLen, width, height);
      break;
    case 'gaussianBlur': {
      const radius = numericParam(config, 'radius', 3);
      ret = module.raw.gaussian_blur(inputPtr, inputLen, width, height, radius);
      break;
    }
    default:
      throw new Error(`unknown image algorithm: ${config.algorithm}`);
  }
  const [outPtr, outLen, , errFlag] = ret;
  if (errFlag !== 0) {
    // The error-slot pointer is an externref — we can't easily pull the string
    // without calling __wbindgen's internal taker. For now, throw a generic error.
    throw new Error(`Wasm image op failed: ${config.algorithm}`);
  }
  return { outPtr, outLen };
}

/* ------------------- numerical ------------------- */

function runNumerical(config: TestConfig, input: NumericalInput): MeasuredRun<Uint8Array> {
  if (config.engine === 'js') {
    if (config.algorithm !== 'matrixMultiply') {
      throw new Error(`unknown numerical algorithm: ${config.algorithm}`);
    }
    return measureWithPhases({
      compute: () => float64ArrayToBytes(jsNumerical.matrixMultiply(input.a, input.b, input.n)),
    });
  }
  if (config.algorithm !== 'matrixMultiply') {
    throw new Error(`unknown numerical algorithm: ${config.algorithm}`);
  }
  const module = getNumericalModule();
  const elementBytes = 8;
  interface NumHandle {
    aPtr: number;
    bPtr: number;
    aLen: number;
    bLen: number;
    n: number;
  }
  interface NumComputed {
    outPtr: number;
    outLenElements: number;
    aPtr: number;
    bPtr: number;
    aLen: number;
    bLen: number;
  }
  return measureWithPhases<NumHandle, NumComputed, Uint8Array>({
    transferIn: (): NumHandle => {
      const aPtr = module.malloc(input.a.length * elementBytes, elementBytes);
      new Float64Array(module.memory.buffer, aPtr, input.a.length).set(input.a);
      const bPtr = module.malloc(input.b.length * elementBytes, elementBytes);
      new Float64Array(module.memory.buffer, bPtr, input.b.length).set(input.b);
      return {
        aPtr,
        bPtr,
        aLen: input.a.length,
        bLen: input.b.length,
        n: input.n,
      };
    },
    compute: (h): NumComputed => {
      const [outPtr, outLenElements] = module.raw.matrix_multiply(
        h.aPtr,
        h.aLen,
        h.bPtr,
        h.bLen,
        h.n,
      );
      return {
        outPtr,
        outLenElements,
        aPtr: h.aPtr,
        bPtr: h.bPtr,
        aLen: h.aLen,
        bLen: h.bLen,
      };
    },
    transferOut: (c): Uint8Array => {
      // Rust owns the drop of the input `&[f64]` allocations via
      // `Vec::from_raw_parts` inside the shim; we only free the
      // output `Vec<f64>` that the raw export hands back. Matches
      // the wasm-bindgen generated wrapper's behaviour exactly.
      const view = new Float64Array(module.memory.buffer, c.outPtr, c.outLenElements);
      const copy = new Float64Array(view);
      module.free(c.outPtr, c.outLenElements * elementBytes, elementBytes);
      return float64ArrayToBytes(copy);
    },
    wasmMemorySize: () => module.memory.buffer.byteLength,
  });
}

function float64ArrayToBytes(arr: Float64Array): Uint8Array {
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength).slice();
}

/* ------------------- misc ------------------- */

function numericParam(config: TestConfig, name: string, fallback: number): number {
  const v = config.params[name];
  return typeof v === 'number' ? v : fallback;
}
