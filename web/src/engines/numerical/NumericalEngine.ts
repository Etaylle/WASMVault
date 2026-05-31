/**
 * Numerical linear-algebra engine interface (Phase 15).
 *
 * The fourth task category beside image / sort / hash. Implementations
 * must be textbook — no tiling, no SIMD, no fused-multiply-add. The
 * comparison we are after is naïve JS vs naïve Wasm; any manual
 * optimisation on one side measures the optimiser, not the language.
 */

export interface NumericalEngine {
  /**
   * Multiply two square `n`×`n` `f64` matrices in row-major layout
   * and return the product as a new `Float64Array`. Input arrays
   * are not mutated.
   */
  matrixMultiply(a: Float64Array, b: Float64Array, n: number): Float64Array;
}
