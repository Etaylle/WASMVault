import { beforeAll, describe, expect, it } from 'vitest';

import { ensureImageWasm } from '../../../src/engines/bootstrap';
import type {
  GaussianRadius,
  ImageEngine,
  RGBAImage,
} from '../../../src/engines/image/ImageEngine';
import { JsImageEngine } from '../../../src/engines/image/JsImageEngine';
import { WasmImageEngine } from '../../../src/engines/image/WasmImageEngine';
import { Mulberry32 } from '../../../src/lib/prng';

const GAUSSIAN_RADII: readonly GaussianRadius[] = [3, 7, 15, 31];

const js: ImageEngine = new JsImageEngine();
let wasm: ImageEngine;

beforeAll(async () => {
  await ensureImageWasm();
  wasm = new WasmImageEngine();
});

function randomImage(width: number, height: number, seed: number): RGBAImage {
  return {
    width,
    height,
    data: new Uint8ClampedArray(new Mulberry32(seed).nextBytes(width * height * 4)),
  };
}

function assertParityWithin1(a: RGBAImage, b: RGBAImage): void {
  expect(b.width).toBe(a.width);
  expect(b.height).toBe(a.height);
  expect(b.data.length).toBe(a.data.length);
  let maxDiff = 0;
  let firstDiffIdx = -1;
  for (let i = 0; i < a.data.length; i++) {
    const diff = Math.abs(a.data[i]! - b.data[i]!);
    if (diff > maxDiff) {
      maxDiff = diff;
      if (firstDiffIdx < 0 && diff > 1) firstDiffIdx = i;
    }
  }
  expect(
    maxDiff,
    `max diff=${maxDiff} at first-out-of-tolerance idx=${firstDiffIdx}`,
  ).toBeLessThanOrEqual(1);
}

describe('JS/Wasm parity — grayscale (±1 per channel)', () => {
  it.each([
    [16, 16, 1],
    [32, 24, 2],
    [64, 64, 3],
    [128, 96, 4],
  ] as const)('%ix%i seed=%i', (w, h, seed) => {
    const input = randomImage(w, h, seed);
    assertParityWithin1(js.grayscale(input), wasm.grayscale(input));
  });
});

describe('JS/Wasm parity — gaussianBlur (±1 per channel)', () => {
  for (const radius of GAUSSIAN_RADII) {
    it(`radius=${radius} 32x32 seed=7`, () => {
      const input = randomImage(32, 32, 7 + radius);
      assertParityWithin1(js.gaussianBlur(input, radius), wasm.gaussianBlur(input, radius));
    });
  }
});

describe('JS/Wasm parity — otsuThreshold (±1 per channel)', () => {
  it.each([
    [16, 16, 11],
    [32, 32, 13],
    [64, 48, 17],
  ] as const)('%ix%i seed=%i', (w, h, seed) => {
    const input = randomImage(w, h, seed);
    assertParityWithin1(js.otsuThreshold(input), wasm.otsuThreshold(input));
  });
});
