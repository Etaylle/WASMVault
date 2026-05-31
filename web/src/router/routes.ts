/**
 * Tiny route parser for the hash router. We keep this outside
 * `useHashRoute.ts` so pure-function parsing stays testable without
 * simulating the browser environment.
 */

export type Route =
  | { readonly kind: 'files' }
  | { readonly kind: 'benchmark' }
  | { readonly kind: 'replay'; readonly runId: string };

/**
 * Accepts a hash path (leading `/`, optional `?query`). Returns the
 * matching `Route`. Unknown paths fall back to `files`, mirroring the
 * "default route" behaviour of `useHashRoute`.
 */
export function parseRoute(path: string): Route {
  const [head, query = ''] = path.split('?');
  if (head === '/benchmark') return { kind: 'benchmark' };
  if (head === '/replay') {
    const params = new URLSearchParams(query);
    const runId = params.get('run');
    if (runId) return { kind: 'replay', runId };
  }
  return { kind: 'files' };
}
