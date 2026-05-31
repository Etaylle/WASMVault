import { beforeAll, describe, expect, it } from 'vitest';

import { ensureImageWasm } from '../../../src/engines/bootstrap';
import type { GaussianRadius, RGBAImage } from '../../../src/engines/image/ImageEngine';
import { WasmImageEngine } from '../../../src/engines/image/WasmImageEngine';
import { Mulberry32 } from '../../../src/lib/prng';

const LUMA_R = 0.299;
const LUMA_G = 0.587;
const LUMA_B = 0.114;
const GAUSSIAN_RADII: readonly GaussianRadius[] = [3, 7, 15, 31];

function makeImage(flat: readonly number[], width: number, height: number): RGBAImage {
  if (flat.length !== width * height * 4) {
    throw new Error(`flat.length=${flat.length}, expected ${width * height * 4}`);
  }
  return { width, height, data: new Uint8ClampedArray(flat) };
}

function randomImage(width: number, height: number, seed: number): RGBAImage {
  return {
    width,
    height,
    data: new Uint8ClampedArray(new Mulberry32(seed).nextBytes(width * height * 4)),
  };
}

function luma(r: number, g: number, b: number): number {
  return Math.round(LUMA_R * r + LUMA_G * g + LUMA_B * b);
}

function assertAlphaPreserved(input: RGBAImage, output: RGBAImage): void {
  for (let i = 3; i < input.data.length; i += 4) {
    expect(output.data[i]).toBe(input.data[i]);
  }
}

let engine: WasmImageEngine;

beforeAll(async () => {
  await ensureImageWasm();
  engine = new WasmImageEngine();
});

describe('WasmImageEngine.grayscale', () => {
  it('applies BT.601 luma to every pixel', () => {
    const input = makeImage(
      [255, 0, 0, 255, 0, 255, 0, 200, 0, 0, 255, 100, 50, 100, 150, 0],
      4,
      1,
    );
    const out = engine.grayscale(input);
    const expected = [
      luma(255, 0, 0),
      luma(255, 0, 0),
      luma(255, 0, 0),
      255,
      luma(0, 255, 0),
      luma(0, 255, 0),
      luma(0, 255, 0),
      200,
      luma(0, 0, 255),
      luma(0, 0, 255),
      luma(0, 0, 255),
      100,
      luma(50, 100, 150),
      luma(50, 100, 150),
      luma(50, 100, 150),
      0,
    ];
    expect(Array.from(out.data)).toEqual(expected);
  });

  it('preserves alpha byte-for-byte', () => {
    const input = randomImage(4, 4, 1);
    assertAlphaPreserved(input, engine.grayscale(input));
  });

  it('produces R==G==B for every output pixel', () => {
    const out = engine.grayscale(randomImage(8, 8, 2));
    for (let i = 0; i < out.data.length; i += 4) {
      expect(out.data[i]).toBe(out.data[i + 1]);
      expect(out.data[i]).toBe(out.data[i + 2]);
    }
  });

  it('does not mutate the input', () => {
    const input = randomImage(4, 4, 3);
    const snapshot = new Uint8ClampedArray(input.data);
    engine.grayscale(input);
    expect(input.data).toEqual(snapshot);
  });

  it('is deterministic (three runs equal)', () => {
    const input = randomImage(8, 8, 4);
    const a = engine.grayscale(input);
    const b = engine.grayscale(input);
    const c = engine.grayscale(input);
    expect(b.data).toEqual(a.data);
    expect(c.data).toEqual(a.data);
  });

  it('throws on dimension/length mismatch', () => {
    const bad: RGBAImage = { width: 2, height: 2, data: new Uint8ClampedArray(4) };
    expect(() => engine.grayscale(bad)).toThrow();
  });
});

describe('WasmImageEngine.gaussianBlur', () => {
  it.each(GAUSSIAN_RADII)('uniform input produces uniform output (radius=%i)', (radius) => {
    const flat: number[] = [];
    for (let i = 0; i < 16; i++) flat.push(100, 150, 200, 255);
    const out = engine.gaussianBlur(makeImage(flat, 4, 4), radius);
    for (let i = 0; i < out.data.length; i += 4) {
      expect(out.data[i]).toBe(100);
      expect(out.data[i + 1]).toBe(150);
      expect(out.data[i + 2]).toBe(200);
      expect(out.data[i + 3]).toBe(255);
    }
  });

  it.each(GAUSSIAN_RADII)('preserves alpha byte-for-byte (radius=%i)', (radius) => {
    const input = randomImage(8, 8, 11);
    assertAlphaPreserved(input, engine.gaussianBlur(input, radius));
  });

  it.each(GAUSSIAN_RADII)('keeps output dimensions identical (radius=%i)', (radius) => {
    const input = randomImage(16, 12, 21);
    const out = engine.gaussianBlur(input, radius);
    expect(out.width).toBe(input.width);
    expect(out.height).toBe(input.height);
    expect(out.data.length).toBe(input.data.length);
  });

  it('is 4-way symmetric for a 4-way symmetric input (radius=3)', () => {
    const v = (x: number, y: number): [number, number, number, number] => {
      const d = Math.max(Math.abs(x - 2), Math.abs(y - 2));
      const g = d === 0 ? 240 : d === 1 ? 160 : 80;
      return [g, g, g, 255];
    };
    const flat: number[] = [];
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) flat.push(...v(x, y));
    const out = engine.gaussianBlur(makeImage(flat, 5, 5), 3);
    const pixel = (x: number, y: number): number => out.data[(y * 5 + x) * 4]!;
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        expect(pixel(x, y)).toBe(pixel(4 - x, y));
        expect(pixel(x, y)).toBe(pixel(x, 4 - y));
        expect(pixel(x, y)).toBe(pixel(y, x));
      }
    }
  });

  it('is deterministic (three runs equal)', () => {
    const input = randomImage(16, 16, 9);
    const a = engine.gaussianBlur(input, 7);
    const b = engine.gaussianBlur(input, 7);
    const c = engine.gaussianBlur(input, 7);
    expect(b.data).toEqual(a.data);
    expect(c.data).toEqual(a.data);
  });

  it('rejects invalid radius', () => {
    expect(() => engine.gaussianBlur(randomImage(4, 4, 1), 5 as GaussianRadius)).toThrow();
  });
});

describe('WasmImageEngine.otsuThreshold', () => {
  it('every R/G/B byte in output is exactly 0 or 255', () => {
    const out = engine.otsuThreshold(randomImage(16, 16, 31));
    for (let i = 0; i < out.data.length; i += 4) {
      expect([0, 255]).toContain(out.data[i]);
      expect([0, 255]).toContain(out.data[i + 1]);
      expect([0, 255]).toContain(out.data[i + 2]);
    }
  });

  it('preserves alpha channel', () => {
    const input = randomImage(8, 8, 44);
    assertAlphaPreserved(input, engine.otsuThreshold(input));
  });

  it('binarizes a bimodal image correctly', () => {
    const input = makeImage(
      [100, 100, 100, 255, 150, 150, 150, 255, 100, 100, 100, 255, 150, 150, 150, 255],
      2,
      2,
    );
    const out = engine.otsuThreshold(input);
    expect(Array.from(out.data)).toEqual([
      0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255, 255, 255, 255, 255,
    ]);
  });

  it('is deterministic (three runs equal)', () => {
    const input = randomImage(16, 16, 52);
    const a = engine.otsuThreshold(input);
    const b = engine.otsuThreshold(input);
    const c = engine.otsuThreshold(input);
    expect(b.data).toEqual(a.data);
    expect(c.data).toEqual(a.data);
  });
});
