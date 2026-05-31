import { beforeAll, describe, expect, it } from 'vitest';

import { ensureCryptoWasm } from '../../../src/engines/bootstrap';
import type { HashEngine } from '../../../src/engines/hash/HashEngine';
import { WasmHashEngine } from '../../../src/engines/hash/WasmHashEngine';
import { Mulberry32 } from '../../../src/lib/prng';
import blake3Vectors from '../../fixtures/blake3-test-vectors.json';
import { SHA256_VECTORS, SHA512_VECTORS } from '../../fixtures/sha-vectors';

type Algo = 'sha256' | 'sha512' | 'blake3';
const ALL_ALGOS: readonly Algo[] = ['sha256', 'sha512', 'blake3'];

function toHex(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s;
}

function hashOneShot(engine: HashEngine, algo: Algo, input: Uint8Array): Uint8Array {
  switch (algo) {
    case 'sha256':
      return engine.sha256(input);
    case 'sha512':
      return engine.sha512(input);
    case 'blake3':
      return engine.blake3(input);
  }
}

function hashStreaming(engine: HashEngine, algo: Algo) {
  switch (algo) {
    case 'sha256':
      return engine.sha256Streaming();
    case 'sha512':
      return engine.sha512Streaming();
    case 'blake3':
      return engine.blake3Streaming();
  }
}

let engine: WasmHashEngine;

beforeAll(async () => {
  await ensureCryptoWasm();
  engine = new WasmHashEngine();
});

describe('WasmHashEngine.sha256 — FIPS 180-4 vectors', () => {
  for (const v of SHA256_VECTORS) {
    it(v.name, () => {
      expect(toHex(engine.sha256(v.input))).toBe(v.digestHex);
    });
  }
});

describe('WasmHashEngine.sha512 — FIPS 180-4 vectors', () => {
  for (const v of SHA512_VECTORS) {
    it(v.name, () => {
      expect(toHex(engine.sha512(v.input))).toBe(v.digestHex);
    });
  }
});

describe('WasmHashEngine — BLAKE3 official test vectors', () => {
  const cases = (blake3Vectors as { cases: Array<{ input_len: number; hash: string }> }).cases;

  function makeInput(len: number): Uint8Array {
    const out = new Uint8Array(len);
    for (let i = 0; i < len; i++) out[i] = i % 251;
    return out;
  }

  const selectedLens = [
    0, 1, 2, 3, 4, 5, 63, 64, 65, 127, 128, 129, 1023, 1024, 1025, 2048, 3072, 4096, 5120, 6144,
    8192,
  ];
  for (const len of selectedLens) {
    const tc = cases.find((c) => c.input_len === len);
    if (!tc) continue;
    const expected32 = tc.hash.slice(0, 64);
    it(`input_len=${len}`, () => {
      const digest = engine.blake3(makeInput(len));
      expect(toHex(digest)).toBe(expected32);
    });
  }
});

describe.each(ALL_ALGOS)('WasmHashEngine.%s streaming', (algo) => {
  it('single update() equals one-shot', () => {
    const input = new Mulberry32(1).nextBytes(5000);
    const h = hashStreaming(engine, algo);
    h.update(input);
    expect(toHex(h.finalize())).toBe(toHex(hashOneShot(engine, algo, input)));
  });

  it.each([1, 7, 32, 63, 64, 65, 1023, 1024, 4096])(
    'chunk-size %i produces the same digest as one-shot',
    (chunkSize) => {
      const input = new Mulberry32(123).nextBytes(12_000);
      const h = hashStreaming(engine, algo);
      for (let i = 0; i < input.length; i += chunkSize) {
        h.update(input.subarray(i, Math.min(i + chunkSize, input.length)));
      }
      expect(toHex(h.finalize())).toBe(toHex(hashOneShot(engine, algo, input)));
    },
  );

  it('empty input is valid', () => {
    const h = hashStreaming(engine, algo);
    const streamed = h.finalize();
    expect(toHex(streamed)).toBe(toHex(hashOneShot(engine, algo, new Uint8Array(0))));
  });
});

describe.each(ALL_ALGOS)('WasmHashEngine.%s invariants', (algo) => {
  it('is deterministic (three runs equal)', () => {
    const input = new Mulberry32(555).nextBytes(4321);
    const a = hashOneShot(engine, algo, input);
    const b = hashOneShot(engine, algo, input);
    const c = hashOneShot(engine, algo, input);
    expect(toHex(b)).toBe(toHex(a));
    expect(toHex(c)).toBe(toHex(a));
  });

  it('output length is correct', () => {
    const out = hashOneShot(engine, algo, new Uint8Array([1, 2, 3]));
    expect(out.length).toBe(algo === 'sha512' ? 64 : 32);
  });
});
