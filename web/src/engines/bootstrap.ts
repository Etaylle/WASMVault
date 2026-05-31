import type {
  CryptoWasmModule,
  ImageWasmModule,
  NumericalWasmModule,
  SortWasmModule,
} from '../instrumentation/WasmModuleHandle';
import initCrypto from '../wasm/crypto/wasm_crypto';
import initImage from '../wasm/image/wasm_image';
import initNumerical from '../wasm/numerical/wasm_numerical';
import initSort from '../wasm/sort/wasm_sort';

type InitFn<T> = (arg?: unknown) => Promise<T>;

async function initForEnvironment<T>(init: InitFn<T>, wasmRelativeUrl: string): Promise<T> {
  if (typeof process !== 'undefined' && process.versions?.node) {
    // Node / Vitest: `fetch` doesn't resolve file:// URLs, so we read the
    // module bytes off disk and hand them to wasm-bindgen directly.
    const [{ readFileSync }, { fileURLToPath }] = await Promise.all([
      import('node:fs'),
      import('node:url'),
    ]);
    const bytes = readFileSync(fileURLToPath(new URL(wasmRelativeUrl, import.meta.url)));
    return init({ module_or_path: bytes });
  }
  return init();
}

let imageModule: ImageWasmModule | null = null;
let sortModule: SortWasmModule | null = null;
let cryptoModule: CryptoWasmModule | null = null;
let numericalModule: NumericalWasmModule | null = null;

let imageInFlight: Promise<void> | null = null;
let sortInFlight: Promise<void> | null = null;
let cryptoInFlight: Promise<void> | null = null;
let numericalInFlight: Promise<void> | null = null;

export function ensureImageWasm(): Promise<void> {
  if (imageModule) return Promise.resolve();
  imageInFlight ??= (async () => {
    const out = await initForEnvironment(
      initImage as InitFn<Awaited<ReturnType<typeof initImage>>>,
      '../wasm/image/wasm_image_bg.wasm',
    );
    imageModule = {
      memory: out.memory,
      malloc: out.__wbindgen_malloc,
      free: out.__wbindgen_free,
      raw: {
        grayscale: out.grayscale,
        gaussian_blur: out.gaussian_blur,
        otsu_threshold: out.otsu_threshold,
      },
    };
  })();
  return imageInFlight;
}

export function ensureSortWasm(): Promise<void> {
  if (sortModule) return Promise.resolve();
  sortInFlight ??= (async () => {
    const out = await initForEnvironment(
      initSort as InitFn<Awaited<ReturnType<typeof initSort>>>,
      '../wasm/sort/wasm_sort_bg.wasm',
    );
    sortModule = {
      memory: out.memory,
      malloc: out.__wbindgen_malloc,
      free: out.__wbindgen_free,
      raw: {
        quicksort: out.quicksort,
        mergesort: out.mergesort,
        radixsort: out.radixsort,
      },
    };
  })();
  return sortInFlight;
}

export function ensureCryptoWasm(): Promise<void> {
  if (cryptoModule) return Promise.resolve();
  cryptoInFlight ??= (async () => {
    const out = await initForEnvironment(
      initCrypto as InitFn<Awaited<ReturnType<typeof initCrypto>>>,
      '../wasm/crypto/wasm_crypto_bg.wasm',
    );
    cryptoModule = {
      memory: out.memory,
      malloc: out.__wbindgen_malloc,
      free: out.__wbindgen_free,
      raw: {
        sha256: out.sha256,
        sha512: out.sha512,
        blake3: out.blake3,
      },
    };
  })();
  return cryptoInFlight;
}

export function getImageModule(): ImageWasmModule {
  if (!imageModule) {
    throw new Error('ensureImageWasm() must be awaited before getImageModule()');
  }
  return imageModule;
}

export function getSortModule(): SortWasmModule {
  if (!sortModule) {
    throw new Error('ensureSortWasm() must be awaited before getSortModule()');
  }
  return sortModule;
}

export function getCryptoModule(): CryptoWasmModule {
  if (!cryptoModule) {
    throw new Error('ensureCryptoWasm() must be awaited before getCryptoModule()');
  }
  return cryptoModule;
}

export function ensureNumericalWasm(): Promise<void> {
  if (numericalModule) return Promise.resolve();
  numericalInFlight ??= (async () => {
    const out = await initForEnvironment(
      initNumerical as InitFn<Awaited<ReturnType<typeof initNumerical>>>,
      '../wasm/numerical/wasm_numerical_bg.wasm',
    );
    numericalModule = {
      memory: out.memory,
      malloc: out.__wbindgen_malloc,
      free: out.__wbindgen_free,
      raw: {
        matrix_multiply: out.matrix_multiply,
      },
    };
  })();
  return numericalInFlight;
}

export function getNumericalModule(): NumericalWasmModule {
  if (!numericalModule) {
    throw new Error('ensureNumericalWasm() must be awaited before getNumericalModule()');
  }
  return numericalModule;
}
