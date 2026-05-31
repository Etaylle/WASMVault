/**
 * Cross-origin isolation gate (Phase 10.1 — measurement hardening).
 *
 * Controlled benchmarks are only methodologically sound if
 * `performance.now()` runs at its full 5 µs resolution. Browsers cap the
 * clock at 100 µs for Spectre mitigation unless the document is marked
 * cross-origin-isolated via COOP + COEP headers.
 *
 * `vite.config.ts` already serves both headers on the dev and preview
 * servers, but a reverse proxy or iframe could strip them. This module
 * surfaces the effective status so the UI can block a run that would
 * produce invalid timings.
 */

export const COI_WARNING_TITLE = 'Cross-origin isolation disabled';

export const COI_WARNING_BODY =
  'performance.now() is capped at 100 µs without cross-origin isolation. ' +
  'Benchmarks are refused until the document is served with ' +
  'Cross-Origin-Opener-Policy: same-origin and ' +
  'Cross-Origin-Embedder-Policy: require-corp.';

/**
 * True when the current document is cross-origin-isolated. Reads the live
 * `crossOriginIsolated` global — no caching, so a test can stub the
 * global to exercise both branches.
 */
export function isCrossOriginIsolated(): boolean {
  return Boolean((globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated);
}
