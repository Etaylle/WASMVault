import { describe, expect, it } from 'vitest';

import { bytesToHex, hexToBytes } from '../../src/lib/hex';

describe('bytesToHex / hexToBytes', () => {
  it('round-trips an arbitrary byte array', () => {
    const bytes = new Uint8Array([0, 1, 15, 16, 127, 128, 255]);
    const hex = bytesToHex(bytes);
    expect(hex).toBe('00010f107f80ff');
    expect(Array.from(hexToBytes(hex))).toEqual(Array.from(bytes));
  });

  it('bytesToHex pads single-digit values to two chars', () => {
    expect(bytesToHex(new Uint8Array([0, 1, 9, 10]))).toBe('0001090a');
  });

  it('hexToBytes rejects odd-length inputs', () => {
    expect(() => hexToBytes('abc')).toThrow();
  });

  it('hexToBytes rejects non-hex characters', () => {
    expect(() => hexToBytes('zz')).toThrow();
  });

  it('bytesToHex of empty array is empty string', () => {
    expect(bytesToHex(new Uint8Array(0))).toBe('');
    expect(Array.from(hexToBytes(''))).toEqual([]);
  });
});
