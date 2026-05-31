import { describe, expect, it } from 'vitest';

import { generateInput } from '../../src/experiment/realEngineDispatch';
import type { TestConfig } from '../../src/experiment/TestMatrix';

function baseConfig(overrides: Partial<TestConfig>): TestConfig {
  return {
    id: 'test',
    category: 'sort',
    algorithm: 'quicksort',
    size: 100,
    variant: 'random',
    engine: 'js',
    seed: 42,
    iterations: { cold: 1, warmup: 5, measure: 30 },
    cooldownMs: 0,
    params: {},
    ...overrides,
  } as TestConfig;
}

describe('generateInput — sort variants', () => {
  it('random: deterministic for fixed seed', () => {
    const a = generateInput(
      baseConfig({ category: 'sort', size: 50, variant: 'random' }),
    ) as Int32Array;
    const b = generateInput(
      baseConfig({ category: 'sort', size: 50, variant: 'random' }),
    ) as Int32Array;
    expect(Array.from(b)).toEqual(Array.from(a));
    expect(a.length).toBe(50);
  });

  it('alreadySorted: returns 0..n-1', () => {
    const input = generateInput(
      baseConfig({ category: 'sort', size: 5, variant: 'alreadySorted' }),
    ) as Int32Array;
    expect(Array.from(input)).toEqual([0, 1, 2, 3, 4]);
  });

  it('reverseSorted: returns n-1..0', () => {
    const input = generateInput(
      baseConfig({ category: 'sort', size: 5, variant: 'reverseSorted' }),
    ) as Int32Array;
    expect(Array.from(input)).toEqual([4, 3, 2, 1, 0]);
  });

  it('fewUnique: every element is in [0, 10)', () => {
    const input = generateInput(
      baseConfig({ category: 'sort', size: 500, variant: 'fewUnique' }),
    ) as Int32Array;
    for (const v of input) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(10);
    }
  });

  it('almostSorted: most elements in sequence, ~5% deviations', () => {
    const n = 100;
    const input = generateInput(
      baseConfig({ category: 'sort', size: n, variant: 'almostSorted' }),
    ) as Int32Array;
    // At most ~5% swaps → at least 90% of positions match sorted order
    let mismatches = 0;
    for (let i = 0; i < n; i++) {
      if (input[i] !== i) mismatches++;
    }
    expect(mismatches).toBeLessThan(0.15 * n); // allow headroom
  });
});

describe('generateInput — hash variants', () => {
  it('random: deterministic byte pattern', () => {
    const a = generateInput(
      baseConfig({ category: 'hash', size: 64, variant: 'random' }),
    ) as Uint8Array;
    const b = generateInput(
      baseConfig({ category: 'hash', size: 64, variant: 'random' }),
    ) as Uint8Array;
    expect(Array.from(b)).toEqual(Array.from(a));
  });

  it('allZero: every byte is 0', () => {
    const input = generateInput(
      baseConfig({ category: 'hash', size: 256, variant: 'allZero' }),
    ) as Uint8Array;
    expect(input.every((b) => b === 0)).toBe(true);
  });

  it('repeating: bytes follow (i & 0xff)', () => {
    const input = generateInput(
      baseConfig({ category: 'hash', size: 300, variant: 'repeating' }),
    ) as Uint8Array;
    for (let i = 0; i < input.length; i++) {
      expect(input[i]).toBe(i & 0xff);
    }
  });
});

describe('generateInput — image variants', () => {
  it('random_noise: deterministic RGBA bytes', () => {
    const cfg = baseConfig({
      category: 'image',
      size: 16,
      variant: 'random_noise',
      params: { width: 4, height: 4 },
    });
    const a = generateInput(cfg) as { data: Uint8ClampedArray };
    const b = generateInput(cfg) as { data: Uint8ClampedArray };
    expect(Array.from(b.data)).toEqual(Array.from(a.data));
    expect(a.data.length).toBe(4 * 4 * 4);
  });

  it('solid_color: all pixels share the same RGB and alpha=255', () => {
    const cfg = baseConfig({
      category: 'image',
      size: 16,
      variant: 'solid_color',
      params: { width: 4, height: 4 },
    });
    const image = generateInput(cfg) as { width: number; height: number; data: Uint8ClampedArray };
    const [r, g, b, a] = [image.data[0]!, image.data[1]!, image.data[2]!, image.data[3]!];
    expect(a).toBe(255);
    for (let i = 0; i < image.data.length; i += 4) {
      expect(image.data[i]).toBe(r);
      expect(image.data[i + 1]).toBe(g);
      expect(image.data[i + 2]).toBe(b);
      expect(image.data[i + 3]).toBe(255);
    }
  });

  it('gradient: R monotonic horizontally, G monotonic vertically', () => {
    const cfg = baseConfig({
      category: 'image',
      size: 32,
      variant: 'gradient',
      params: { width: 8, height: 4 },
    });
    const image = generateInput(cfg) as { width: number; height: number; data: Uint8ClampedArray };
    // Row 0: R varies by column
    const r0 = Array.from({ length: 8 }, (_, x) => image.data[x * 4]!);
    for (let x = 1; x < 8; x++) {
      expect(r0[x]!).toBeGreaterThanOrEqual(r0[x - 1]!);
    }
    // Column 0: G varies by row
    const g0 = Array.from({ length: 4 }, (_, y) => image.data[y * 8 * 4 + 1]!);
    for (let y = 1; y < 4; y++) {
      expect(g0[y]!).toBeGreaterThanOrEqual(g0[y - 1]!);
    }
  });
});
