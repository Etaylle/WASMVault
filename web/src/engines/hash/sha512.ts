import type { StreamingHasher } from './HashEngine';

// FIPS 180-4 SHA-512. 64-bit words are represented as (hi, lo) pairs of
// unsigned 32-bit halves. The arithmetic is straightforward 32-bit int math
// with an explicit carry from the low half into the high half.

// prettier-ignore
const K_HI = /* @__PURE__ */ new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2, 0xca273ece, 0xd186b8c7,
  0xeada7dd6, 0xf57d4f7f, 0x06f067aa, 0x0a637dc5, 0x113f9804, 0x1b710b35,
  0x28db77f5, 0x32caab7b, 0x3c9ebe0a, 0x431d67c4, 0x4cc5d4be, 0x597f299c,
  0x5fcb6fab, 0x6c44198c,
]);

// prettier-ignore
const K_LO = /* @__PURE__ */ new Uint32Array([
  0xd728ae22, 0x23ef65cd, 0xec4d3b2f, 0x8189dbbc, 0xf348b538, 0xb605d019,
  0xaf194f9b, 0xda6d8118, 0xa3030242, 0x45706fbe, 0x4ee4b28c, 0xd5ffb4e2,
  0xf27b896f, 0x3b1696b1, 0x25c71235, 0xcf692694, 0x9ef14ad2, 0x384f25e3,
  0x8b8cd5b5, 0x77ac9c65, 0x592b0275, 0x6ea6e483, 0xbd41fbd4, 0x831153b5,
  0xee66dfab, 0x2db43210, 0x98fb213f, 0xbeef0ee4, 0x3da88fc2, 0x930aa725,
  0xe003826f, 0x0a0e6e70, 0x46d22ffc, 0x5c26c926, 0x5ac42aed, 0x9d95b3df,
  0x8baf63de, 0x3c77b2a8, 0x47edaee6, 0x1482353b, 0x4cf10364, 0xbc423001,
  0xd0f89791, 0x0654be30, 0xd6ef5218, 0x5565a910, 0x5771202a, 0x32bbd1b8,
  0xb8d2d0c8, 0x5141ab53, 0xdf8eeb99, 0xe19b48a8, 0xc5c95a63, 0xe3418acb,
  0x7763e373, 0xd6b2b8a3, 0x5defb2fc, 0x43172f60, 0xa1f0ab72, 0x1a6439ec,
  0x23631e28, 0xde82bde9, 0xb2c67915, 0xe372532b, 0xea26619c, 0x21c0c207,
  0xcde0eb1e, 0xee6ed178, 0x72176fba, 0xa2c898a6, 0xbef90dae, 0x131c471b,
  0x23047d84, 0x40c72493, 0x15c9bebc, 0x9c100d4c, 0xcb3e42b6, 0xfc657e2a,
  0x3ad6faec, 0x4a475817,
]);

const H0_HI = /* @__PURE__ */ new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);
const H0_LO = /* @__PURE__ */ new Uint32Array([
  0xf3bcc908, 0x84caa73b, 0xfe94f82b, 0x5f1d36f1, 0xade682d1, 0x2b3e6c1f, 0xfb41bd6b, 0x137e2179,
]);

export class Sha512 implements StreamingHasher {
  private readonly stateHi = new Uint32Array(H0_HI);
  private readonly stateLo = new Uint32Array(H0_LO);
  private readonly buffer = new Uint8Array(128);
  private readonly wHi = new Uint32Array(80);
  private readonly wLo = new Uint32Array(80);
  private bufferLen = 0;
  private byteLen = 0;
  private finalized = false;

  update(chunk: Uint8Array): void {
    if (this.finalized) {
      throw new Error('Sha512: update() called after finalize()');
    }
    const len = chunk.length;
    let offset = 0;
    if (this.bufferLen > 0) {
      const needed = 128 - this.bufferLen;
      const take = Math.min(needed, len);
      this.buffer.set(chunk.subarray(0, take), this.bufferLen);
      this.bufferLen += take;
      offset += take;
      if (this.bufferLen === 128) {
        this.compress(this.buffer, 0);
        this.bufferLen = 0;
      }
    }
    while (len - offset >= 128) {
      this.compress(chunk, offset);
      offset += 128;
    }
    if (offset < len) {
      this.buffer.set(chunk.subarray(offset), 0);
      this.bufferLen = len - offset;
    }
    this.byteLen += len;
  }

  finalize(): Uint8Array {
    if (this.finalized) {
      throw new Error('Sha512: finalize() called twice');
    }
    this.finalized = true;

    const bitLen = this.byteLen * 8;
    this.buffer[this.bufferLen++] = 0x80;
    if (this.bufferLen > 112) {
      this.buffer.fill(0, this.bufferLen, 128);
      this.compress(this.buffer, 0);
      this.bufferLen = 0;
    }
    // Zero bytes [bufferLen..128). The top 8 bytes of the 128-bit length are
    // always 0 for messages shorter than 2^64 bits (covers any realistic
    // input); the low 8 bytes are overwritten below.
    this.buffer.fill(0, this.bufferLen, 128);
    const hi = Math.floor(bitLen / 0x100000000);
    const lo = bitLen >>> 0;
    // bytes 112..119 are the top 64 bits of the length (already zero);
    // bytes 120..127 are the bottom 64 bits.
    this.buffer[120] = (hi >>> 24) & 0xff;
    this.buffer[121] = (hi >>> 16) & 0xff;
    this.buffer[122] = (hi >>> 8) & 0xff;
    this.buffer[123] = hi & 0xff;
    this.buffer[124] = (lo >>> 24) & 0xff;
    this.buffer[125] = (lo >>> 16) & 0xff;
    this.buffer[126] = (lo >>> 8) & 0xff;
    this.buffer[127] = lo & 0xff;
    this.compress(this.buffer, 0);

    const out = new Uint8Array(64);
    for (let i = 0; i < 8; i++) {
      const h = this.stateHi[i]!;
      const l = this.stateLo[i]!;
      const off = i * 8;
      out[off] = (h >>> 24) & 0xff;
      out[off + 1] = (h >>> 16) & 0xff;
      out[off + 2] = (h >>> 8) & 0xff;
      out[off + 3] = h & 0xff;
      out[off + 4] = (l >>> 24) & 0xff;
      out[off + 5] = (l >>> 16) & 0xff;
      out[off + 6] = (l >>> 8) & 0xff;
      out[off + 7] = l & 0xff;
    }
    return out;
  }

  private compress(src: Uint8Array, base: number): void {
    const wHi = this.wHi;
    const wLo = this.wLo;
    for (let i = 0; i < 16; i++) {
      const off = base + i * 8;
      wHi[i] = (src[off]! << 24) | (src[off + 1]! << 16) | (src[off + 2]! << 8) | src[off + 3]!;
      wLo[i] = (src[off + 4]! << 24) | (src[off + 5]! << 16) | (src[off + 6]! << 8) | src[off + 7]!;
    }
    for (let t = 16; t < 80; t++) {
      const x15Hi = wHi[t - 15]!;
      const x15Lo = wLo[t - 15]!;
      // σ0(x) = ROTR(x,1) ^ ROTR(x,8) ^ SHR(x,7)
      const s0Hi =
        ((x15Hi >>> 1) | (x15Lo << 31)) ^ ((x15Hi >>> 8) | (x15Lo << 24)) ^ (x15Hi >>> 7);
      const s0Lo =
        ((x15Lo >>> 1) | (x15Hi << 31)) ^
        ((x15Lo >>> 8) | (x15Hi << 24)) ^
        ((x15Lo >>> 7) | (x15Hi << 25));
      const x2Hi = wHi[t - 2]!;
      const x2Lo = wLo[t - 2]!;
      // σ1(x) = ROTR(x,19) ^ ROTR(x,61) ^ SHR(x,6)
      const s1Hi = ((x2Hi >>> 19) | (x2Lo << 13)) ^ ((x2Lo >>> 29) | (x2Hi << 3)) ^ (x2Hi >>> 6);
      const s1Lo =
        ((x2Lo >>> 19) | (x2Hi << 13)) ^
        ((x2Hi >>> 29) | (x2Lo << 3)) ^
        ((x2Lo >>> 6) | (x2Hi << 26));
      // 64-bit add of four halves; compute low with carry into high.
      const loSum = (s1Lo >>> 0) + (wLo[t - 7]! >>> 0) + (s0Lo >>> 0) + (wLo[t - 16]! >>> 0);
      const carry = Math.floor(loSum / 0x100000000);
      wLo[t] = loSum | 0;
      wHi[t] = (s1Hi + wHi[t - 7]! + s0Hi + wHi[t - 16]! + carry) | 0;
    }

    let aHi = this.stateHi[0]!;
    let aLo = this.stateLo[0]!;
    let bHi = this.stateHi[1]!;
    let bLo = this.stateLo[1]!;
    let cHi = this.stateHi[2]!;
    let cLo = this.stateLo[2]!;
    let dHi = this.stateHi[3]!;
    let dLo = this.stateLo[3]!;
    let eHi = this.stateHi[4]!;
    let eLo = this.stateLo[4]!;
    let fHi = this.stateHi[5]!;
    let fLo = this.stateLo[5]!;
    let gHi = this.stateHi[6]!;
    let gLo = this.stateLo[6]!;
    let hHi = this.stateHi[7]!;
    let hLo = this.stateLo[7]!;

    for (let t = 0; t < 80; t++) {
      // Σ1(e) = ROTR(e,14) ^ ROTR(e,18) ^ ROTR(e,41)
      const S1Hi =
        ((eHi >>> 14) | (eLo << 18)) ^ ((eHi >>> 18) | (eLo << 14)) ^ ((eLo >>> 9) | (eHi << 23));
      const S1Lo =
        ((eLo >>> 14) | (eHi << 18)) ^ ((eLo >>> 18) | (eHi << 14)) ^ ((eHi >>> 9) | (eLo << 23));
      // Ch(e,f,g) = (e AND f) XOR ((NOT e) AND g)
      const chHi = (eHi & fHi) ^ (~eHi & gHi);
      const chLo = (eLo & fLo) ^ (~eLo & gLo);
      // T1 = h + Σ1(e) + Ch(e,f,g) + K[t] + W[t]
      const t1Lo = (hLo >>> 0) + (S1Lo >>> 0) + (chLo >>> 0) + (K_LO[t]! >>> 0) + (wLo[t]! >>> 0);
      const t1Carry = Math.floor(t1Lo / 0x100000000);
      const t1LoI = t1Lo | 0;
      const t1HiI = (hHi + S1Hi + chHi + K_HI[t]! + wHi[t]! + t1Carry) | 0;
      // Σ0(a) = ROTR(a,28) ^ ROTR(a,34) ^ ROTR(a,39)
      const S0Hi =
        ((aHi >>> 28) | (aLo << 4)) ^ ((aLo >>> 2) | (aHi << 30)) ^ ((aLo >>> 7) | (aHi << 25));
      const S0Lo =
        ((aLo >>> 28) | (aHi << 4)) ^ ((aHi >>> 2) | (aLo << 30)) ^ ((aHi >>> 7) | (aLo << 25));
      // Maj(a,b,c)
      const majHi = (aHi & bHi) ^ (aHi & cHi) ^ (bHi & cHi);
      const majLo = (aLo & bLo) ^ (aLo & cLo) ^ (bLo & cLo);
      // T2 = Σ0(a) + Maj(a,b,c)
      const t2Lo = (S0Lo >>> 0) + (majLo >>> 0);
      const t2Carry = Math.floor(t2Lo / 0x100000000);
      const t2LoI = t2Lo | 0;
      const t2HiI = (S0Hi + majHi + t2Carry) | 0;
      // Shift working vars: h=g, g=f, f=e, e=d+T1, d=c, c=b, b=a, a=T1+T2.
      hHi = gHi;
      hLo = gLo;
      gHi = fHi;
      gLo = fLo;
      fHi = eHi;
      fLo = eLo;
      const eNewLo = (dLo >>> 0) + (t1LoI >>> 0);
      eHi = (dHi + t1HiI + Math.floor(eNewLo / 0x100000000)) | 0;
      eLo = eNewLo | 0;
      dHi = cHi;
      dLo = cLo;
      cHi = bHi;
      cLo = bLo;
      bHi = aHi;
      bLo = aLo;
      const aNewLo = (t1LoI >>> 0) + (t2LoI >>> 0);
      aHi = (t1HiI + t2HiI + Math.floor(aNewLo / 0x100000000)) | 0;
      aLo = aNewLo | 0;
    }

    // H[i] += var[i]
    const add = (idx: number, vHi: number, vLo: number): void => {
      const sLo = (this.stateLo[idx]! >>> 0) + (vLo >>> 0);
      this.stateHi[idx] = (this.stateHi[idx]! + vHi + Math.floor(sLo / 0x100000000)) | 0;
      this.stateLo[idx] = sLo | 0;
    };
    add(0, aHi, aLo);
    add(1, bHi, bLo);
    add(2, cHi, cLo);
    add(3, dHi, dLo);
    add(4, eHi, eLo);
    add(5, fHi, fLo);
    add(6, gHi, gLo);
    add(7, hHi, hLo);
  }
}

export function sha512(input: Uint8Array): Uint8Array {
  const h = new Sha512();
  h.update(input);
  return h.finalize();
}
