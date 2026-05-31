import { describe, expect, it } from 'vitest';

import { crc32, encodeZip } from '../../src/persistence/zip';

function u32(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset]! |
    (bytes[offset + 1]! << 8) |
    (bytes[offset + 2]! << 16) |
    (bytes[offset + 3]! << 24)
  );
}

describe('crc32', () => {
  it('matches the canonical PKZIP value for ASCII "123456789"', () => {
    // CRC-32/IEEE of "123456789" is 0xCBF43926 — standard reference.
    const bytes = new TextEncoder().encode('123456789');
    expect(crc32(bytes).toString(16).padStart(8, '0')).toBe('cbf43926');
  });

  it('returns 0 for the empty input', () => {
    expect(crc32(new Uint8Array(0))).toBe(0);
  });
});

describe('encodeZip', () => {
  const encoder = new TextEncoder();

  it('produces a non-empty container with the PK signature', () => {
    const zip = encodeZip([{ name: 'hello.txt', bytes: encoder.encode('hi') }]);
    expect(zip.length).toBeGreaterThan(0);
    // Local file header starts with 0x04034b50 in little-endian.
    expect(u32(zip, 0)).toBe(0x04034b50);
    // End of central directory signature somewhere in the tail.
    const lastFour = u32(zip, zip.length - 22);
    expect(lastFour).toBe(0x06054b50);
  });

  it('is byte-deterministic across invocations with the same input', () => {
    const files = [
      { name: 'a.txt', bytes: encoder.encode('first') },
      { name: 'b.txt', bytes: encoder.encode('second') },
    ];
    const a = encodeZip(files);
    const b = encodeZip(files);
    expect(a).toEqual(b);
  });

  it('is order-sensitive: same files in different order produce different bytes', () => {
    const files = [
      { name: 'a.txt', bytes: encoder.encode('first') },
      { name: 'b.txt', bytes: encoder.encode('second') },
    ];
    const aFirst = encodeZip(files);
    const bFirst = encodeZip([...files].reverse());
    expect(aFirst).not.toEqual(bFirst);
  });

  it('records uncompressed size = compressed size = actual length (STORE)', () => {
    const payload = encoder.encode('exactly twenty chars');
    const zip = encodeZip([{ name: 'f.txt', bytes: payload }]);
    // Offsets 18 and 22 in the local header carry the sizes.
    expect(u32(zip, 18)).toBe(payload.length);
    expect(u32(zip, 22)).toBe(payload.length);
  });

  it('handles empty files without corrupting offsets', () => {
    const zip = encodeZip([
      { name: 'empty.txt', bytes: new Uint8Array(0) },
      { name: 'other.txt', bytes: encoder.encode('x') },
    ]);
    expect(u32(zip, 0)).toBe(0x04034b50);
    // Count entries via the EOCD record — offset 8 from EOCD.
    const eocdOffset = zip.length - 22;
    const entryCount = zip[eocdOffset + 8]! | (zip[eocdOffset + 9]! << 8);
    expect(entryCount).toBe(2);
  });
});
