import { describe, expect, it } from 'vitest';

import type { HashEngine } from '../../../src/engines/hash/HashEngine';
import { JsHashEngine } from '../../../src/engines/hash/JsHashEngine';
import { Mulberry32 } from '../../../src/lib/prng';
import blake3Vectors from '../../fixtures/blake3-test-vectors.json';
import { SHA256_VECTORS, SHA512_VECTORS } from '../../fixtures/sha-vectors';

type Algo = 'sha256' | 'sha512' | 'blake3';
const SHA_ALGOS: readonly Algo[] = ['sha256', 'sha512'];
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

describe('JsHashEngine.sha256 — FIPS 180-4 vectors', () => {
  const engine = new JsHashEngine();
  for (const v of SHA256_VECTORS) {
    it(v.name, () => {
      expect(toHex(engine.sha256(v.input))).toBe(v.digestHex);
    });
  }
});

describe('JsHashEngine.sha512 — FIPS 180-4 vectors', () => {
  const engine = new JsHashEngine();
  for (const v of SHA512_VECTORS) {
    it(v.name, () => {
      expect(toHex(engine.sha512(v.input))).toBe(v.digestHex);
    });
  }
});

describe('JsHashEngine — BLAKE3 official test vectors', () => {
  const engine = new JsHashEngine();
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
    const expected32 = tc.hash.slice(0, 64); // first 32 bytes
    it(`input_len=${len}`, () => {
      const digest = engine.blake3(makeInput(len));
      expect(toHex(digest)).toBe(expected32);
    });
  }
});

describe.each(SHA_ALGOS)('JsHashEngine.%s matches crypto.subtle', (algo) => {
  const engine = new JsHashEngine();
  const algoName = algo === 'sha256' ? 'SHA-256' : 'SHA-512';

  for (const len of [0, 1, 55, 56, 63, 64, 65, 127, 128, 129, 1024, 65_537]) {
    it(`input length ${len}`, async () => {
      const input = new Mulberry32(len + 1).nextBytes(len);
      const ours = hashOneShot(engine, algo, input);
      // `.slice()` makes a fresh ArrayBuffer-backed view — TS lib.dom's newer
      // `digest` signature rejects `ArrayBufferLike`-backed typed arrays.
      const subtleBuf = await globalThis.crypto.subtle.digest(algoName, input.slice());
      const expected = new Uint8Array(subtleBuf);
      expect(toHex(ours)).toBe(toHex(expected));
    });
  }
});

describe.each(ALL_ALGOS)('JsHashEngine.%s streaming', (algo) => {
  const engine = new JsHashEngine();

  it('single full-buffer update() equals one-shot', () => {
    const input = new Mulberry32(1).nextBytes(5000);
    const h = hashStreaming(engine, algo);
    h.update(input);
    const streamed = h.finalize();
    const oneShot = hashOneShot(engine, algo, input);
    expect(toHex(streamed)).toBe(toHex(oneShot));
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

  it('random chunk boundaries match one-shot', () => {
    const input = new Mulberry32(77).nextBytes(50_000);
    const rng = new Mulberry32(999);
    const h = hashStreaming(engine, algo);
    let i = 0;
    while (i < input.length) {
      const take = Math.min(rng.nextInt(4096) + 1, input.length - i);
      h.update(input.subarray(i, i + take));
      i += take;
    }
    expect(toHex(h.finalize())).toBe(toHex(hashOneShot(engine, algo, input)));
  });

  it('update() after finalize() throws', () => {
    const h = hashStreaming(engine, algo);
    h.update(new Uint8Array([1, 2, 3]));
    h.finalize();
    expect(() => h.update(new Uint8Array([4]))).toThrow();
  });

  it('finalize() twice throws', () => {
    const h = hashStreaming(engine, algo);
    h.update(new Uint8Array([1, 2, 3]));
    h.finalize();
    expect(() => h.finalize()).toThrow();
  });

  it('empty input is valid', () => {
    const h = hashStreaming(engine, algo);
    const streamed = h.finalize();
    const oneShot = hashOneShot(engine, algo, new Uint8Array(0));
    expect(toHex(streamed)).toBe(toHex(oneShot));
  });
});

describe.each(ALL_ALGOS)('JsHashEngine.%s invariants', (algo) => {
  const engine = new JsHashEngine();

  it('is deterministic (three runs equal)', () => {
    const input = new Mulberry32(555).nextBytes(4321);
    const a = hashOneShot(engine, algo, input);
    const b = hashOneShot(engine, algo, input);
    const c = hashOneShot(engine, algo, input);
    expect(toHex(b)).toBe(toHex(a));
    expect(toHex(c)).toBe(toHex(a));
  });

  it('does not mutate the input', () => {
    const input = new Mulberry32(42).nextBytes(1000);
    const snapshot = new Uint8Array(input);
    hashOneShot(engine, algo, input);
    expect(input).toEqual(snapshot);
  });

  it('output length is correct', () => {
    const out = hashOneShot(engine, algo, new Uint8Array([1, 2, 3]));
    expect(out.length).toBe(algo === 'sha512' ? 64 : 32);
  });
});
