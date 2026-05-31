import type { StreamingHasher } from './HashEngine';

// Pure-JS port of the BLAKE3 reference implementation
// (https://github.com/BLAKE3-team/BLAKE3/blob/master/reference_impl/reference_impl.rs).
// No SIMD; the faster Rust+Wasm side may use wasm-simd and that asymmetry is
// an intentional research signal.

const OUT_LEN = 32;
const BLOCK_LEN = 64;
const CHUNK_LEN = 1024;

// Flags
const CHUNK_START = 1 << 0;
const CHUNK_END = 1 << 1;
const PARENT = 1 << 2;
const ROOT = 1 << 3;

// Same initial constants as SHA-256.
const IV = /* @__PURE__ */ new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);

const MSG_PERMUTATION = [2, 6, 3, 10, 7, 0, 4, 13, 1, 11, 12, 5, 9, 14, 15, 8] as const;

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

function g(
  state: Uint32Array,
  a: number,
  b: number,
  c: number,
  d: number,
  mx: number,
  my: number,
): void {
  state[a] = (state[a]! + state[b]! + mx) | 0;
  state[d] = rotr(state[d]! ^ state[a]!, 16);
  state[c] = (state[c]! + state[d]!) | 0;
  state[b] = rotr(state[b]! ^ state[c]!, 12);
  state[a] = (state[a]! + state[b]! + my) | 0;
  state[d] = rotr(state[d]! ^ state[a]!, 8);
  state[c] = (state[c]! + state[d]!) | 0;
  state[b] = rotr(state[b]! ^ state[c]!, 7);
}

function round(state: Uint32Array, m: Uint32Array): void {
  // columns
  g(state, 0, 4, 8, 12, m[0]!, m[1]!);
  g(state, 1, 5, 9, 13, m[2]!, m[3]!);
  g(state, 2, 6, 10, 14, m[4]!, m[5]!);
  g(state, 3, 7, 11, 15, m[6]!, m[7]!);
  // diagonals
  g(state, 0, 5, 10, 15, m[8]!, m[9]!);
  g(state, 1, 6, 11, 12, m[10]!, m[11]!);
  g(state, 2, 7, 8, 13, m[12]!, m[13]!);
  g(state, 3, 4, 9, 14, m[14]!, m[15]!);
}

function permute(m: Uint32Array): void {
  const tmp = new Uint32Array(16);
  for (let i = 0; i < 16; i++) tmp[i] = m[MSG_PERMUTATION[i]!]!;
  for (let i = 0; i < 16; i++) m[i] = tmp[i]!;
}

/**
 * BLAKE3 compression. `state16` is filled in-place; the caller must have
 * already initialized it to `[cv | IV[0..4] | counter_lo | counter_hi | block_len | flags]`.
 * `block16` is the message block and will be mutated by the permutation.
 */
function compress(state16: Uint32Array, block16: Uint32Array): void {
  round(state16, block16);
  permute(block16);
  round(state16, block16);
  permute(block16);
  round(state16, block16);
  permute(block16);
  round(state16, block16);
  permute(block16);
  round(state16, block16);
  permute(block16);
  round(state16, block16);
  permute(block16);
  round(state16, block16);
}

function buildState(
  cv: Uint32Array,
  counter: number,
  blockLen: number,
  flags: number,
): Uint32Array {
  const s = new Uint32Array(16);
  for (let i = 0; i < 8; i++) s[i] = cv[i]!;
  for (let i = 0; i < 4; i++) s[8 + i] = IV[i]!;
  s[12] = counter >>> 0;
  // Chunk counters go beyond 2^32 only for inputs > 4 TiB; Math.floor for
  // the high half stays exact up to 2^53 bytes of input.
  s[13] = Math.floor(counter / 0x100000000) >>> 0;
  s[14] = blockLen;
  s[15] = flags;
  return s;
}

function bytesToWordsLE(bytes: Uint8Array, out: Uint32Array): void {
  // Reads up to 16 little-endian 32-bit words from a 64-byte block.
  for (let i = 0; i < 16; i++) {
    const off = i * 4;
    out[i] =
      bytes[off]! | (bytes[off + 1]! << 8) | (bytes[off + 2]! << 16) | (bytes[off + 3]! << 24);
  }
}

/** Output node — a deferred compression that can produce CV, parent-CV or root bytes. */
interface Output {
  inputCv: Uint32Array;
  block: Uint32Array;
  counter: number;
  blockLen: number;
  flags: number;
}

function chainingValue(o: Output): Uint32Array {
  const state = buildState(o.inputCv, o.counter, o.blockLen, o.flags);
  const block = new Uint32Array(o.block);
  compress(state, block);
  // First 8 words XOR'd with state[8..16]
  const cv = new Uint32Array(8);
  for (let i = 0; i < 8; i++) cv[i] = state[i]! ^ state[i + 8]!;
  return cv;
}

function rootOutputBytes(o: Output, outLen: number): Uint8Array {
  const out = new Uint8Array(outLen);
  let written = 0;
  let outputBlockCounter = 0;
  while (written < outLen) {
    const state = buildState(o.inputCv, outputBlockCounter, o.blockLen, o.flags | ROOT);
    const block = new Uint32Array(o.block);
    compress(state, block);
    // Full root-block output = 64 bytes: state[0..8] ^ state[8..16] for the
    // first 32 bytes, then state[8..16] ^ inputCv[0..8] for the next 32 bytes.
    for (let i = 0; i < 8; i++) state[i] = state[i]! ^ state[i + 8]!;
    for (let i = 0; i < 8; i++) state[i + 8] = state[i + 8]! ^ o.inputCv[i]!;
    const blockBytes = 2 * OUT_LEN;
    const take = Math.min(blockBytes, outLen - written);
    for (let i = 0; i < take; i++) {
      const wordIdx = i >>> 2;
      const byteIdx = i & 3;
      out[written + i] = (state[wordIdx]! >>> (byteIdx * 8)) & 0xff;
    }
    written += take;
    outputBlockCounter++;
  }
  return out;
}

class ChunkState {
  readonly chunkCounter: number;
  readonly flags: number;
  cv: Uint32Array;
  readonly block = new Uint8Array(BLOCK_LEN);
  blockLen = 0;
  blocksCompressed = 0;

  constructor(keyWords: Uint32Array, chunkCounter: number, flags: number) {
    this.cv = new Uint32Array(keyWords);
    this.chunkCounter = chunkCounter;
    this.flags = flags;
  }

  len(): number {
    return BLOCK_LEN * this.blocksCompressed + this.blockLen;
  }

  private startFlag(): number {
    return this.blocksCompressed === 0 ? CHUNK_START : 0;
  }

  update(input: Uint8Array, offsetIn: number, endIn: number): number {
    let offset = offsetIn;
    while (offset < endIn) {
      if (this.blockLen === BLOCK_LEN) {
        const blockWords = new Uint32Array(16);
        bytesToWordsLE(this.block, blockWords);
        const state = buildState(
          this.cv,
          this.chunkCounter,
          BLOCK_LEN,
          this.flags | this.startFlag(),
        );
        compress(state, blockWords);
        for (let i = 0; i < 8; i++) this.cv[i] = state[i]! ^ state[i + 8]!;
        this.blocksCompressed += 1;
        this.block.fill(0);
        this.blockLen = 0;
      }
      const want = BLOCK_LEN - this.blockLen;
      const take = Math.min(want, endIn - offset);
      this.block.set(input.subarray(offset, offset + take), this.blockLen);
      this.blockLen += take;
      offset += take;
    }
    return offset;
  }

  output(): Output {
    const blockWords = new Uint32Array(16);
    bytesToWordsLE(this.block, blockWords);
    return {
      inputCv: new Uint32Array(this.cv),
      block: blockWords,
      counter: this.chunkCounter,
      blockLen: this.blockLen,
      flags: this.flags | this.startFlag() | CHUNK_END,
    };
  }
}

function parentOutput(
  leftCv: Uint32Array,
  rightCv: Uint32Array,
  keyWords: Uint32Array,
  flags: number,
): Output {
  const block = new Uint32Array(16);
  for (let i = 0; i < 8; i++) block[i] = leftCv[i]!;
  for (let i = 0; i < 8; i++) block[8 + i] = rightCv[i]!;
  return {
    inputCv: new Uint32Array(keyWords),
    block,
    counter: 0,
    blockLen: BLOCK_LEN,
    flags: flags | PARENT,
  };
}

function parentCv(
  leftCv: Uint32Array,
  rightCv: Uint32Array,
  keyWords: Uint32Array,
  flags: number,
): Uint32Array {
  return chainingValue(parentOutput(leftCv, rightCv, keyWords, flags));
}

export class Blake3 implements StreamingHasher {
  private readonly keyWords: Uint32Array;
  private readonly flags = 0;
  private chunkState: ChunkState;
  private readonly cvStack: Uint32Array[] = [];
  private finalized = false;

  constructor() {
    this.keyWords = new Uint32Array(IV);
    this.chunkState = new ChunkState(this.keyWords, 0, this.flags);
  }

  update(chunk: Uint8Array): void {
    if (this.finalized) {
      throw new Error('Blake3: update() called after finalize()');
    }
    let offset = 0;
    const end = chunk.length;
    while (offset < end) {
      if (this.chunkState.len() === CHUNK_LEN) {
        const chunkCv = chainingValue(this.chunkState.output());
        const totalChunks = this.chunkState.chunkCounter + 1;
        this.addChunkChainingValue(chunkCv, totalChunks);
        this.chunkState = new ChunkState(this.keyWords, totalChunks, this.flags);
      }
      const want = CHUNK_LEN - this.chunkState.len();
      const take = Math.min(want, end - offset);
      offset = this.chunkState.update(chunk, offset, offset + take);
    }
  }

  finalize(): Uint8Array {
    if (this.finalized) {
      throw new Error('Blake3: finalize() called twice');
    }
    this.finalized = true;
    let output = this.chunkState.output();
    for (let i = this.cvStack.length - 1; i >= 0; i--) {
      output = parentOutput(this.cvStack[i]!, chainingValue(output), this.keyWords, this.flags);
    }
    return rootOutputBytes(output, OUT_LEN);
  }

  private addChunkChainingValue(newCvIn: Uint32Array, totalChunksIn: number): void {
    let newCv = newCvIn;
    let totalChunks = totalChunksIn;
    // While the number of total chunks is even, merge the top of the stack.
    while ((totalChunks & 1) === 0) {
      const popped = this.cvStack.pop();
      if (!popped) break;
      newCv = parentCv(popped, newCv, this.keyWords, this.flags);
      totalChunks = Math.floor(totalChunks / 2);
    }
    this.cvStack.push(newCv);
  }
}

export function blake3(input: Uint8Array): Uint8Array {
  const h = new Blake3();
  h.update(input);
  return h.finalize();
}
