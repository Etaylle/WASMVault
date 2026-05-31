import * as wasm from '../../wasm/crypto/wasm_crypto';

import type { HashEngine, StreamingHasher } from './HashEngine';

export class WasmHashEngine implements HashEngine {
  sha256(input: Uint8Array): Uint8Array {
    return wasm.sha256(input);
  }

  sha512(input: Uint8Array): Uint8Array {
    return wasm.sha512(input);
  }

  blake3(input: Uint8Array): Uint8Array {
    return wasm.blake3(input);
  }

  sha256Streaming(): StreamingHasher {
    // wasm-bindgen's class is structurally compatible with StreamingHasher:
    // `update(chunk): void` and `finalize(): Uint8Array`.
    return new wasm.WasmSha256() as unknown as StreamingHasher;
  }

  sha512Streaming(): StreamingHasher {
    return new wasm.WasmSha512() as unknown as StreamingHasher;
  }

  blake3Streaming(): StreamingHasher {
    return new wasm.WasmBlake3() as unknown as StreamingHasher;
  }
}
