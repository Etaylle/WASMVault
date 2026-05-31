import { describe, expect, it } from 'vitest';

import { deriveSeed, generateMatrix, type MatrixParams } from '../../src/experiment/TestMatrix';

const baseParams: MatrixParams = {
  entries: [
    {
      category: 'sort',
      algorithm: 'quicksort',
      sizes: [1_000, 10_000],
      variants: ['random', 'alreadySorted'],
    },
    {
      category: 'hash',
      algorithm: 'sha256',
      sizes: [1024, 1_048_576],
      variants: ['random'],
    },
  ],
  engines: ['js', 'wasm'],
  iterations: { cold: 1, warmup: 5, measure: 30 },
  cooldownMs: 100,
  masterSeed: 42,
};

describe('generateMatrix', () => {
  it('produces the cartesian product of entries × sizes × variants × engines', () => {
    const matrix = generateMatrix(baseParams);
    // sort: 2 sizes × 2 variants × 2 engines = 8
    // hash: 2 sizes × 1 variant × 2 engines = 4
    expect(matrix).toHaveLength(12);
  });

  it('every config has a unique id', () => {
    const ids = new Set(generateMatrix(baseParams).map((c) => c.id));
    expect(ids.size).toBe(12);
  });

  it('config ids encode category, algorithm, size, variant, engine', () => {
    const matrix = generateMatrix(baseParams);
    for (const cfg of matrix) {
      expect(cfg.id).toBe(
        `${cfg.category}:${cfg.algorithm}:${cfg.size}:${cfg.variant}:${cfg.engine}`,
      );
    }
  });

  it('order is deterministic for the same masterSeed', () => {
    const a = generateMatrix(baseParams).map((c) => c.id);
    const b = generateMatrix(baseParams).map((c) => c.id);
    expect(b).toEqual(a);
  });

  it('order differs for different masterSeeds', () => {
    const a = generateMatrix(baseParams).map((c) => c.id);
    const b = generateMatrix({ ...baseParams, masterSeed: 43 }).map((c) => c.id);
    expect(b).not.toEqual(a);
    // but the multisets must match
    expect([...b].sort()).toEqual([...a].sort());
  });

  it('propagates iterations and cooldown verbatim', () => {
    const matrix = generateMatrix(baseParams);
    for (const cfg of matrix) {
      expect(cfg.iterations).toEqual(baseParams.iterations);
      expect(cfg.cooldownMs).toBe(baseParams.cooldownMs);
    }
  });

  it('per-config seed is deterministic and derived from masterSeed + group key', () => {
    const m1 = generateMatrix(baseParams);
    const m2 = generateMatrix(baseParams);
    for (let i = 0; i < m1.length; i++) {
      const a = m1[i]!;
      const b = m2.find((c) => c.id === a.id)!;
      expect(b.seed).toBe(a.seed);
      const groupKey = `${a.category}:${a.algorithm}:${a.size}:${a.variant}`;
      expect(a.seed).toBe(deriveSeed(baseParams.masterSeed, groupKey));
    }
  });

  it('paired JS and Wasm configs share a seed so they receive identical inputs', () => {
    const matrix = generateMatrix(baseParams);
    const byGroup = new Map<string, typeof matrix>();
    for (const c of matrix) {
      const k = `${c.category}:${c.algorithm}:${c.size}:${c.variant}`;
      const list = byGroup.get(k) ?? [];
      list.push(c);
      byGroup.set(k, list);
    }
    for (const [k, group] of byGroup) {
      const js = group.find((c) => c.engine === 'js');
      const wasm = group.find((c) => c.engine === 'wasm');
      if (!js || !wasm) continue;
      expect(js.seed, `JS/Wasm seed mismatch for group ${k}`).toBe(wasm.seed);
    }
  });

  it('per-entry params are frozen and attached to every derived config', () => {
    const matrix = generateMatrix({
      ...baseParams,
      entries: [
        {
          category: 'image',
          algorithm: 'gaussianBlur',
          sizes: [640 * 480],
          variants: ['random'],
          params: { width: 640, height: 480, radius: 3 },
        },
      ],
    });
    for (const cfg of matrix) {
      expect(cfg.params).toEqual({ width: 640, height: 480, radius: 3 });
      expect(Object.isFrozen(cfg.params)).toBe(true);
    }
  });
});

describe('deriveSeed', () => {
  it('is deterministic', () => {
    expect(deriveSeed(42, 'foo')).toBe(deriveSeed(42, 'foo'));
  });

  it('differs between distinct ids', () => {
    expect(deriveSeed(42, 'a')).not.toBe(deriveSeed(42, 'b'));
  });

  it('differs between distinct master seeds', () => {
    expect(deriveSeed(1, 'foo')).not.toBe(deriveSeed(2, 'foo'));
  });

  it('returns a non-negative uint32', () => {
    const seed = deriveSeed(0xfff_ffff, 'some:long:id:here');
    expect(seed).toBeGreaterThanOrEqual(0);
    expect(seed).toBeLessThan(2 ** 32);
    expect(Number.isInteger(seed)).toBe(true);
  });
});
