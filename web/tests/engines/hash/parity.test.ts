import { beforeAll, describe, expect, it } from 'vitest';

import { ensureCryptoWasm } from '../../../src/engines/bootstrap';
import type { HashEngine } from '../../../src/engines/hash/HashEngine';
import { JsHashEngine } from '../../../src/engines/hash/JsHashEngine';
import { WasmHashEngine } from '../../../src/engines/hash/WasmHashEngine';
import { Mulberry32 } from '../../../src/lib/prng';

type Algo = 'sha256' | 'sha512' | 'blake3';
const ALGOS: readonly Algo[] = ['sha256', 'sha512', 'blake3'];
const PARITY_LENGTHS = [0, 1, 31, 32, 63, 64, 65, 127, 128, 129, 1023, 1024, 1025, 10_000, 65_537];

const js: HashEngine = new JsHashEngine();
let wasm: HashEngine;

beforeAll(async () => {
  await ensureCryptoWasm();
  wasm = new WasmHashEngine();
});

function oneShot(engine: HashEngine, algo: Algo, input: Uint8Array): Uint8Array {
  switch (algo) {
    case 'sha256':
      return engine.sha256(input);
    case 'sha512':
      return engine.sha512(input);
    case 'blake3':
      return engine.blake3(input);
  }
}

function streamFactory(engine: HashEngine, algo: Algo) {
  switch (algo) {
    case 'sha256':
      return engine.sha256Streaming();
    case 'sha512':
      return engine.sha512Streaming();
    case 'blake3':
      return engine.blake3Streaming();
  }
}

describe.each(ALGOS)('JS/Wasm parity — %s one-shot', (algo) => {
  it.each(PARITY_LENGTHS)('%i bytes', (len) => {
    const input = new Mulberry32(len + 13).nextBytes(len);
    const jsOut = oneShot(js, algo, input);
    const wasmOut = oneShot(wasm, algo, input);
    expect(Array.from(wasmOut)).toEqual(Array.from(jsOut));
  });
});

describe.each(ALGOS)('JS/Wasm parity — %s streaming', (algo) => {
  it.each([1, 7, 32, 64, 1024])('chunk=%i over 20 KB', (chunk) => {
    const input = new Mulberry32(chunk + 101).nextBytes(20_000);
    const jsHasher = streamFactory(js, algo);
    const wasmHasher = streamFactory(wasm, algo);
    for (let i = 0; i < input.length; i += chunk) {
      const slice = input.subarray(i, Math.min(i + chunk, input.length));
      jsHasher.update(slice);
      wasmHasher.update(slice);
    }
    expect(Array.from(wasmHasher.finalize())).toEqual(Array.from(jsHasher.finalize()));
  });
});
