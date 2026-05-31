import { describe, expect, it } from 'vitest';

import { Mulberry32 } from '../src/lib/prng';

describe('Mulberry32', () => {
  it('produces identical nextU32 sequences for the same seed', () => {
    const a = new Mulberry32(42);
    const b = new Mulberry32(42);
    for (let i = 0; i < 1000; i++) {
      expect(b.nextU32()).toBe(a.nextU32());
    }
  });

  it('nextBytes is reproducible byte-for-byte', () => {
    const a = new Mulberry32(123);
    const b = new Mulberry32(123);
    expect(b.nextBytes(1024)).toEqual(a.nextBytes(1024));
  });

  it('nextBytes handles non-multiple-of-4 lengths', () => {
    const r = new Mulberry32(1);
    expect(r.nextBytes(0).length).toBe(0);
    expect(r.nextBytes(3).length).toBe(3);
    expect(new Mulberry32(1).nextBytes(7).length).toBe(7);
  });

  it('nextInt32Array is reproducible', () => {
    const a = new Mulberry32(7).nextInt32Array(256);
    const b = new Mulberry32(7).nextInt32Array(256);
    expect(b).toEqual(a);
    expect(a.length).toBe(256);
  });

  it('next() stays within [0, 1)', () => {
    const r = new Mulberry32(7);
    for (let i = 0; i < 10_000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('nextInt(max) stays within [0, max) and returns integers', () => {
    const r = new Mulberry32(99);
    for (let i = 0; i < 10_000; i++) {
      const v = r.nextInt(17);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(17);
      expect(Number.isInteger(v)).toBe(true);
    }
  });

  it('nextInt rejects invalid max', () => {
    const r = new Mulberry32(0);
    expect(() => r.nextInt(0)).toThrow(RangeError);
    expect(() => r.nextInt(-1)).toThrow(RangeError);
    expect(() => r.nextInt(1.5)).toThrow(RangeError);
  });

  it('shuffle is deterministic for the same seed', () => {
    const a = new Mulberry32(5).shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const b = new Mulberry32(5).shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(b).toEqual(a);
  });

  it('shuffle preserves the multiset of elements', () => {
    const input = Array.from({ length: 200 }, (_, i) => i);
    const shuffled = new Mulberry32(1).shuffle([...input]);
    expect([...shuffled].sort((x, y) => x - y)).toEqual(input);
  });

  it('clone forks without advancing the original', () => {
    const a = new Mulberry32(10);
    a.nextU32();
    const b = a.clone();
    expect(b.state).toBe(a.state);
    // one step from the same state yields the same output
    const va = a.nextU32();
    const vb = b.nextU32();
    expect(vb).toBe(va);
    // continuing to draw from `a` must not disturb `b`
    const bStateBefore = b.state;
    a.nextU32();
    expect(b.state).toBe(bStateBefore);
  });
});
