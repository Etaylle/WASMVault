import { Blake3, blake3 } from './blake3';
import type { HashEngine, StreamingHasher } from './HashEngine';
import { Sha256, sha256 } from './sha256';
import { Sha512, sha512 } from './sha512';

export class JsHashEngine implements HashEngine {
  sha256(input: Uint8Array): Uint8Array {
    return sha256(input);
  }
  sha512(input: Uint8Array): Uint8Array {
    return sha512(input);
  }
  blake3(input: Uint8Array): Uint8Array {
    return blake3(input);
  }
  sha256Streaming(): StreamingHasher {
    return new Sha256();
  }
  sha512Streaming(): StreamingHasher {
    return new Sha512();
  }
  blake3Streaming(): StreamingHasher {
    return new Blake3();
  }
}
