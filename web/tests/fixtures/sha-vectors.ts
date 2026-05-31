/**
 * FIPS 180-4 test vectors for SHA-256 and SHA-512.
 * Sources:
 *  - NIST CAVP: https://csrc.nist.gov/projects/cryptographic-algorithm-validation-program/secure-hashing
 *  - RFC 6234 Appendix A (cross-referenced)
 */

export interface HashVector {
  readonly name: string;
  readonly input: Uint8Array;
  readonly digestHex: string;
}

const MILLION = 1_000_000;

function utf8(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}

function repeated(byte: number, n: number): Uint8Array {
  return new Uint8Array(n).fill(byte);
}

export const SHA256_VECTORS: readonly HashVector[] = [
  {
    name: 'empty',
    input: new Uint8Array(0),
    digestHex: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  },
  {
    name: '"abc"',
    input: utf8('abc'),
    digestHex: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  },
  {
    name: '448-bit message',
    input: utf8('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'),
    digestHex: '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
  },
  {
    name: '896-bit message',
    input: utf8(
      'abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu',
    ),
    digestHex: 'cf5b16a778af8380036ce59e7b0492370b249b11e8f07a51afac45037afee9d1',
  },
  {
    name: 'one million "a"',
    input: repeated(0x61, MILLION),
    digestHex: 'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0',
  },
];

export const SHA512_VECTORS: readonly HashVector[] = [
  {
    name: 'empty',
    input: new Uint8Array(0),
    digestHex:
      'cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce' +
      '47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e',
  },
  {
    name: '"abc"',
    input: utf8('abc'),
    digestHex:
      'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a' +
      '2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
  },
  {
    name: '896-bit message',
    input: utf8(
      'abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu',
    ),
    digestHex:
      '8e959b75dae313da8cf4f72814fc143f8f7779c6eb9f7fa17299aeadb6889018' +
      '501d289e4900f7e4331b99dec4b5433ac7d329eeb6dd26545e96e55b874be909',
  },
  {
    name: 'one million "a"',
    input: repeated(0x61, MILLION),
    digestHex:
      'e718483d0ce769644e2e42c7bc15b4638e1f98b13b2044285632a803afa973eb' +
      'de0ff244877ea60a4cb0432ce577c31beb009c5c2c49aa2e4eadb217ad8cc09b',
  },
];
