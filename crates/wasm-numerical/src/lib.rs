//! Numerical-linear-algebra category for WasmVault (Phase 15).
//!
//! One deliberate textbook implementation per primitive: no SIMD
//! annotations, no manual vectorisation, no crate dependencies
//! beyond `wasm-bindgen`. The thesis measures what `rustc
//! --release` + wasm-pack emit naïvely, not what a hand-tuned
//! kernel can achieve — the comparison against a textbook
//! JavaScript implementation is then fair.

mod matmul;

use wasm_bindgen::prelude::*;

/// Multiply two square `n`×`n` row-major `f64` matrices and return
/// the product. Panics if `a.len()` or `b.len()` does not equal
/// `n * n`.
///
/// The traversal order is `ijk` — for each output cell `c[i][j]` we
/// accumulate `a[i][k] * b[k][j]` over `k`. This is the textbook
/// form every JavaScript reference implementation mirrors, so the
/// rounding order matches bit-for-bit when the target lacks
/// fused-multiply-add (which `wasm32-unknown-unknown` does by
/// default).
#[wasm_bindgen]
pub fn matrix_multiply(a: &[f64], b: &[f64], n: usize) -> Vec<f64> {
    matmul::matrix_multiply(a, b, n)
}
