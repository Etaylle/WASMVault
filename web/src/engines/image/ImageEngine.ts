/**
 * RGBA image buffer — row-major, 4 bytes per pixel (R, G, B, A).
 * Structurally compatible with the DOM `ImageData` type.
 */
export interface RGBAImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

/** Allowed Gaussian blur radii (CLAUDE.md §Image Processing). */
export type GaussianRadius = 3 | 7 | 15 | 31;

/**
 * Image-processing engine. Every method must be pure (no side effects, no
 * global state, no mutation of the input). Each method returns a freshly
 * allocated `RGBAImage`.
 */
export interface ImageEngine {
  /**
   * Converts to grayscale using ITU-R BT.601 luma:
   * `Y = round(0.299·R + 0.587·G + 0.114·B)`.
   * Output has `R = G = B = Y` and alpha preserved byte-for-byte.
   */
  grayscale(input: RGBAImage): RGBAImage;

  /**
   * Separable Gaussian blur with σ = radius/2. Horizontal pass followed by
   * vertical pass over the luma channels (alpha passed through unchanged).
   */
  gaussianBlur(input: RGBAImage, radius: GaussianRadius): RGBAImage;

  /**
   * Otsu binarization: compute the luma histogram, choose the threshold that
   * maximizes inter-class variance, and emit a binary image where every
   * R/G/B byte is exactly 0 or 255 and alpha is preserved.
   */
  otsuThreshold(input: RGBAImage): RGBAImage;
}
