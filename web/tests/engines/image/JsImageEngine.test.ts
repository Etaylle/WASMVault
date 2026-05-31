import { describe, expect, it } from 'vitest';

import type { GaussianRadius, RGBAImage } from '../../../src/engines/image/ImageEngine';
import { JsImageEngine } from '../../../src/engines/image/JsImageEngine';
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

describe('JsImageEngine.grayscale', () => {
  const engine = new JsImageEngine();

  it('applies BT.601 luma to every pixel', () => {
    // Four pixels: pure colors + white + black with varied alpha.
    const input = makeImage(
      [255, 0, 0, 255, 0, 255, 0, 200, 0, 0, 255, 100, 50, 100, 150, 0],
      4,
      1,
    );
    const out = engine.grayscale(input);
    expect(out.width).toBe(4);
    expect(out.height).toBe(1);
    expect(out.data.length).toBe(16);

    // Expected per pixel: Y = round(0.299R + 0.587G + 0.114B); alpha unchanged.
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
    const out = engine.grayscale(input);
    assertAlphaPreserved(input, out);
  });

  it('produces R==G==B for every output pixel', () => {
    const input = randomImage(8, 8, 2);
    const out = engine.grayscale(input);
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
});

describe('JsImageEngine.gaussianBlur', () => {
  const engine = new JsImageEngine();

  it.each(GAUSSIAN_RADII)('uniform input produces uniform output (radius=%i)', (radius) => {
    const flat: number[] = [];
    for (let i = 0; i < 16; i++) flat.push(100, 150, 200, 255);
    const input = makeImage(flat, 4, 4);
    const out = engine.gaussianBlur(input, radius);
    for (let i = 0; i < out.data.length; i += 4) {
      expect(out.data[i]).toBe(100);
      expect(out.data[i + 1]).toBe(150);
      expect(out.data[i + 2]).toBe(200);
      expect(out.data[i + 3]).toBe(255);
    }
  });

  it.each(GAUSSIAN_RADII)('preserves alpha channel byte-for-byte (radius=%i)', (radius) => {
    const input = randomImage(8, 8, 11);
    const out = engine.gaussianBlur(input, radius);
    assertAlphaPreserved(input, out);
  });

  it.each(GAUSSIAN_RADII)('keeps output dimensions identical (radius=%i)', (radius) => {
    const input = randomImage(16, 12, 21);
    const out = engine.gaussianBlur(input, radius);
    expect(out.width).toBe(input.width);
    expect(out.height).toBe(input.height);
    expect(out.data.length).toBe(input.data.length);
  });

  it('is 4-way symmetric for a 4-way symmetric input (radius=3)', () => {
    // 5x5 input symmetric about both axes: high spike in the middle, ring of
    // mid values, low at corners. The output must retain 4-way symmetry.
    const v = (x: number, y: number): [number, number, number, number] => {
      const dx = Math.abs(x - 2);
      const dy = Math.abs(y - 2);
      const d = Math.max(dx, dy);
      const g = d === 0 ? 240 : d === 1 ? 160 : 80;
      return [g, g, g, 255];
    };
    const flat: number[] = [];
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) flat.push(...v(x, y));
    const input = makeImage(flat, 5, 5);
    const out = engine.gaussianBlur(input, 3);
    const pixel = (x: number, y: number): number => out.data[(y * 5 + x) * 4]!;
    // horizontal / vertical mirror and 90° rotations must all agree
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        expect(pixel(x, y)).toBe(pixel(4 - x, y));
        expect(pixel(x, y)).toBe(pixel(x, 4 - y));
        expect(pixel(x, y)).toBe(pixel(y, x));
      }
    }
  });

  it('keeps values in [0, 255]', () => {
    const input = randomImage(16, 16, 7);
    const out = engine.gaussianBlur(input, 7);
    for (const v of out.data) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(255);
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

  it('does not mutate the input', () => {
    const input = randomImage(8, 8, 13);
    const snapshot = new Uint8ClampedArray(input.data);
    engine.gaussianBlur(input, 15);
    expect(input.data).toEqual(snapshot);
  });
});

describe('JsImageEngine.otsuThreshold', () => {
  const engine = new JsImageEngine();

  it('every R/G/B byte in output is exactly 0 or 255', () => {
    const input = randomImage(16, 16, 31);
    const out = engine.otsuThreshold(input);
    for (let i = 0; i < out.data.length; i += 4) {
      const r = out.data[i];
      const g = out.data[i + 1];
      const b = out.data[i + 2];
      expect([0, 255]).toContain(r);
      expect([0, 255]).toContain(g);
      expect([0, 255]).toContain(b);
    }
  });

  it('preserves alpha channel', () => {
    const input = randomImage(8, 8, 44);
    const out = engine.otsuThreshold(input);
    assertAlphaPreserved(input, out);
  });

  it('binarizes a bimodal image correctly', () => {
    // 2×2 image: two gray-100 pixels, two gray-150 pixels.
    const input = makeImage(
      [100, 100, 100, 255, 150, 150, 150, 255, 100, 100, 100, 255, 150, 150, 150, 255],
      2,
      2,
    );
    const out = engine.otsuThreshold(input);
    // Low-luma pixels → 0, high-luma pixels → 255 (alpha preserved).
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

  it('does not mutate the input', () => {
    const input = randomImage(8, 8, 61);
    const snapshot = new Uint8ClampedArray(input.data);
    engine.otsuThreshold(input);
    expect(input.data).toEqual(snapshot);
  });
});
