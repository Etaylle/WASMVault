import { describe, expect, it } from 'vitest';

import { PRESETS, presetMatrix } from '../../src/experiment/matrixPresets';
import { generateMatrix } from '../../src/experiment/TestMatrix';

describe('PRESETS', () => {
  it('exposes quick / medium / full presets with consistent metadata', () => {
    for (const name of ['quick', 'medium', 'full'] as const) {
      const p = PRESETS[name];
      expect(p.name).toBe(name);
      expect(p.label).toBeTruthy();
      expect(p.description).toBeTruthy();
      expect(p.entries.length).toBeGreaterThan(0);
      expect(p.iterations.cold).toBe(1);
      expect(p.iterations.warmup).toBe(5);
      expect(p.iterations.measure).toBe(30);
    }
  });

  it('quick preset covers all four categories', () => {
    const cats = new Set(PRESETS.quick.entries.map((e) => e.category));
    expect(cats).toEqual(new Set(['image', 'sort', 'hash', 'numerical']));
  });

  it('image entries carry width/height params', () => {
    for (const entry of PRESETS.medium.entries) {
      if (entry.category !== 'image') continue;
      expect(entry.params?.width).toBeGreaterThan(0);
      expect(entry.params?.height).toBeGreaterThan(0);
      // size == width * height
      const w = Number(entry.params!.width);
      const h = Number(entry.params!.height);
      expect(entry.sizes[0]).toBe(w * h);
    }
  });

  it('full preset contains the standard 5 sort variants', () => {
    const sortEntry = PRESETS.full.entries.find((e) => e.category === 'sort');
    expect(sortEntry).toBeDefined();
    expect(new Set(sortEntry!.variants)).toEqual(
      new Set(['random', 'alreadySorted', 'reverseSorted', 'fewUnique', 'almostSorted']),
    );
  });
});

describe('presetMatrix', () => {
  it('filters entries by selected categories', () => {
    const matrix = presetMatrix('medium', { categories: ['hash'], engines: ['js', 'wasm'] }, 42);
    for (const entry of matrix.entries) {
      expect(entry.category).toBe('hash');
    }
  });

  it('propagates engines + masterSeed + iterations', () => {
    const matrix = presetMatrix('quick', { categories: ['sort'], engines: ['wasm'] }, 123);
    expect(matrix.engines).toEqual(['wasm']);
    expect(matrix.masterSeed).toBe(123);
    expect(matrix.iterations).toEqual(PRESETS.quick.iterations);
    expect(matrix.cooldownMs).toBe(PRESETS.quick.cooldownMs);
  });

  it('generateMatrix(presetMatrix()) is deterministic for the same seed', () => {
    const params = presetMatrix(
      'quick',
      { categories: ['image', 'sort', 'hash', 'numerical'], engines: ['js', 'wasm'] },
      42,
    );
    const a = generateMatrix(params).map((c) => c.id);
    const b = generateMatrix(params).map((c) => c.id);
    expect(b).toEqual(a);
  });
});
