/**
 * Incremental hasher. `update` may be called any number of times; `finalize`
 * returns the digest and the hasher must not be used afterwards.
 */
export interface StreamingHasher {
  update(chunk: Uint8Array): void;
  finalize(): Uint8Array;
}

/**
 * Cryptographic hash engine (not keyed). One-shot methods take the full input
 * and return a digest. Streaming factories return a `StreamingHasher` that the
 * caller drives with `update(chunk)` + `finalize()`.
 *
 * For any input and any chunking pattern, `*Streaming` applied piecewise must
 * produce the same digest as the corresponding one-shot call — this is a
 * validation invariant (CLAUDE.md §Hashing).
 */
export interface HashEngine {
  /** FIPS 180-4 SHA-256. Output: 32 bytes. */
  sha256(input: Uint8Array): Uint8Array;

  /** FIPS 180-4 SHA-512. Output: 64 bytes. */
  sha512(input: Uint8Array): Uint8Array;

  /** BLAKE3 (single-shot, no keying, no context). Output: 32 bytes. */
  blake3(input: Uint8Array): Uint8Array;

  sha256Streaming(): StreamingHasher;
  sha512Streaming(): StreamingHasher;
  blake3Streaming(): StreamingHasher;
}
