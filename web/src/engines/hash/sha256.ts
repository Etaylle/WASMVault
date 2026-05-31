import type { StreamingHasher } from './HashEngine';

// FIPS 180-4 SHA-256 round constants (first 32 bits of fractional parts of
// cube roots of first 64 primes).
const K = /* @__PURE__ */ new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

// Initial hash values (first 32 bits of fractional parts of square roots of
// first 8 primes).
const H0 = /* @__PURE__ */ new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

export class Sha256 implements StreamingHasher {
  private readonly state = new Uint32Array(H0);
  private readonly buffer = new Uint8Array(64);
  private readonly w = new Uint32Array(64);
  private bufferLen = 0;
  private byteLen = 0;
  private finalized = false;

  update(chunk: Uint8Array): void {
    if (this.finalized) {
      throw new Error('Sha256: update() called after finalize()');
    }
    const len = chunk.length;
    let offset = 0;
    if (this.bufferLen > 0) {
      const needed = 64 - this.bufferLen;
      const take = Math.min(needed, len);
      this.buffer.set(chunk.subarray(0, take), this.bufferLen);
      this.bufferLen += take;
      offset += take;
      if (this.bufferLen === 64) {
        this.compress(this.buffer);
        this.bufferLen = 0;
      }
    }
    while (len - offset >= 64) {
      this.compress(chunk.subarray(offset, offset + 64));
      offset += 64;
    }
    if (offset < len) {
      this.buffer.set(chunk.subarray(offset), 0);
      this.bufferLen = len - offset;
    }
    this.byteLen += len;
  }

  finalize(): Uint8Array {
    if (this.finalized) {
      throw new Error('Sha256: finalize() called twice');
    }
    this.finalized = true;

    const bitLen = this.byteLen * 8;
    this.buffer[this.bufferLen++] = 0x80;
    if (this.bufferLen > 56) {
      this.buffer.fill(0, this.bufferLen, 64);
      this.compress(this.buffer);
      this.bufferLen = 0;
    }
    this.buffer.fill(0, this.bufferLen, 56);
    const hi = Math.floor(bitLen / 0x100000000);
    const lo = bitLen >>> 0;
    this.buffer[56] = (hi >>> 24) & 0xff;
    this.buffer[57] = (hi >>> 16) & 0xff;
    this.buffer[58] = (hi >>> 8) & 0xff;
    this.buffer[59] = hi & 0xff;
    this.buffer[60] = (lo >>> 24) & 0xff;
    this.buffer[61] = (lo >>> 16) & 0xff;
    this.buffer[62] = (lo >>> 8) & 0xff;
    this.buffer[63] = lo & 0xff;
    this.compress(this.buffer);

    const out = new Uint8Array(32);
    for (let i = 0; i < 8; i++) {
      const v = this.state[i]!;
      out[i * 4] = (v >>> 24) & 0xff;
      out[i * 4 + 1] = (v >>> 16) & 0xff;
      out[i * 4 + 2] = (v >>> 8) & 0xff;
      out[i * 4 + 3] = v & 0xff;
    }
    return out;
  }

  private compress(block: Uint8Array): void {
    const w = this.w;
    for (let i = 0; i < 16; i++) {
      const off = i * 4;
      w[i] =
        (block[off]! << 24) | (block[off + 1]! << 16) | (block[off + 2]! << 8) | block[off + 3]!;
    }
    for (let t = 16; t < 64; t++) {
      const wt15 = w[t - 15]!;
      const wt2 = w[t - 2]!;
      const s0 = rotr(wt15, 7) ^ rotr(wt15, 18) ^ (wt15 >>> 3);
      const s1 = rotr(wt2, 17) ^ rotr(wt2, 19) ^ (wt2 >>> 10);
      w[t] = (w[t - 16]! + s0 + w[t - 7]! + s1) | 0;
    }
    let a = this.state[0]!;
    let b = this.state[1]!;
    let c = this.state[2]!;
    let d = this.state[3]!;
    let e = this.state[4]!;
    let f = this.state[5]!;
    let g = this.state[6]!;
    let h = this.state[7]!;
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[t]! + w[t]!) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    this.state[0] = (this.state[0]! + a) | 0;
    this.state[1] = (this.state[1]! + b) | 0;
    this.state[2] = (this.state[2]! + c) | 0;
    this.state[3] = (this.state[3]! + d) | 0;
    this.state[4] = (this.state[4]! + e) | 0;
    this.state[5] = (this.state[5]! + f) | 0;
    this.state[6] = (this.state[6]! + g) | 0;
    this.state[7] = (this.state[7]! + h) | 0;
  }
}

export function sha256(input: Uint8Array): Uint8Array {
  const h = new Sha256();
  h.update(input);
  return h.finalize();
}
