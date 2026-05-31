import type { GaussianRadius, ImageEngine, RGBAImage } from './ImageEngine';

const LUMA_R = 0.299;
const LUMA_G = 0.587;
const LUMA_B = 0.114;

export class JsImageEngine implements ImageEngine {
  grayscale(input: RGBAImage): RGBAImage {
    const src = input.data;
    const n = src.length;
    const out = new Uint8ClampedArray(n);
    for (let i = 0; i < n; i += 4) {
      const y = Math.round(LUMA_R * src[i]! + LUMA_G * src[i + 1]! + LUMA_B * src[i + 2]!);
      out[i] = y;
      out[i + 1] = y;
      out[i + 2] = y;
      out[i + 3] = src[i + 3]!;
    }
    return { width: input.width, height: input.height, data: out };
  }

  gaussianBlur(input: RGBAImage, radius: GaussianRadius): RGBAImage {
    const { width, height, data } = input;
    const sigma = radius / 2;
    const kernel = buildGaussianKernel(radius, sigma);
    const temp = new Uint8ClampedArray(data.length);
    const out = new Uint8ClampedArray(data.length);
    convolveHorizontal(data, temp, width, height, kernel, radius);
    convolveVertical(temp, out, width, height, kernel, radius);
    return { width, height, data: out };
  }

  otsuThreshold(input: RGBAImage): RGBAImage {
    const src = input.data;
    const n = src.length;
    const pixelCount = n / 4;

    const luma = new Uint8Array(pixelCount);
    const hist = new Uint32Array(256);
    for (let i = 0, p = 0; i < n; i += 4, p++) {
      const y = Math.round(LUMA_R * src[i]! + LUMA_G * src[i + 1]! + LUMA_B * src[i + 2]!);
      luma[p] = y;
      hist[y]!++;
    }

    // Otsu's method: threshold maximizing inter-class variance.
    let sumTotal = 0;
    for (let i = 0; i < 256; i++) {
      sumTotal += i * hist[i]!;
    }
    let sumB = 0;
    let wB = 0;
    let maxVar = -1;
    let threshold = 0;
    for (let t = 0; t < 256; t++) {
      wB += hist[t]!;
      if (wB === 0) continue;
      const wF = pixelCount - wB;
      if (wF === 0) break;
      sumB += t * hist[t]!;
      const mB = sumB / wB;
      const mF = (sumTotal - sumB) / wF;
      const diff = mB - mF;
      const between = wB * wF * diff * diff;
      if (between > maxVar) {
        maxVar = between;
        threshold = t;
      }
    }

    const out = new Uint8ClampedArray(n);
    for (let i = 0, p = 0; i < n; i += 4, p++) {
      const v = luma[p]! > threshold ? 255 : 0;
      out[i] = v;
      out[i + 1] = v;
      out[i + 2] = v;
      out[i + 3] = src[i + 3]!;
    }
    return { width: input.width, height: input.height, data: out };
  }
}

function buildGaussianKernel(radius: number, sigma: number): Float64Array {
  const size = radius * 2 + 1;
  const kernel = new Float64Array(size);
  const twoSigmaSq = 2 * sigma * sigma;
  let sum = 0;
  for (let i = 0; i < size; i++) {
    const x = i - radius;
    const v = Math.exp(-(x * x) / twoSigmaSq);
    kernel[i] = v;
    sum += v;
  }
  for (let i = 0; i < size; i++) {
    kernel[i]! /= sum;
  }
  return kernel;
}

function convolveHorizontal(
  src: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  width: number,
  height: number,
  kernel: Float64Array,
  radius: number,
): void {
  const size = radius * 2 + 1;
  for (let y = 0; y < height; y++) {
    const rowStart = y * width * 4;
    for (let x = 0; x < width; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let k = 0; k < size; k++) {
        let sx = x + k - radius;
        if (sx < 0) sx = 0;
        else if (sx >= width) sx = width - 1;
        const w = kernel[k]!;
        const off = rowStart + sx * 4;
        r += w * src[off]!;
        g += w * src[off + 1]!;
        b += w * src[off + 2]!;
      }
      const off = rowStart + x * 4;
      dst[off] = Math.round(r);
      dst[off + 1] = Math.round(g);
      dst[off + 2] = Math.round(b);
      dst[off + 3] = src[off + 3]!;
    }
  }
}

function convolveVertical(
  src: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  width: number,
  height: number,
  kernel: Float64Array,
  radius: number,
): void {
  const size = radius * 2 + 1;
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let k = 0; k < size; k++) {
        let sy = y + k - radius;
        if (sy < 0) sy = 0;
        else if (sy >= height) sy = height - 1;
        const w = kernel[k]!;
        const off = (sy * width + x) * 4;
        r += w * src[off]!;
        g += w * src[off + 1]!;
        b += w * src[off + 2]!;
      }
      const off = (y * width + x) * 4;
      dst[off] = Math.round(r);
      dst[off + 1] = Math.round(g);
      dst[off + 2] = Math.round(b);
      dst[off + 3] = src[off + 3]!;
    }
  }
}
