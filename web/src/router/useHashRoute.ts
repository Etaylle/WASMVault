import { useEffect, useState } from 'react';

/**
 * Tiny hash router. Returns the current hash path (without the leading `#`),
 * defaulting to `'/'` when the URL has no hash. Subscribes to `hashchange`
 * so React components re-render on navigation.
 *
 * Avoids `react-router` — CLAUDE.md limits external deps to React / Vite /
 * Recharts / idb.
 */
export function useHashRoute(): string {
  const [route, setRoute] = useState<string>(readRoute);
  useEffect(() => {
    const handler = (): void => setRoute(readRoute());
    window.addEventListener('hashchange', handler);
    return () => window.removeEventListener('hashchange', handler);
  }, []);
  return route;
}

function readRoute(): string {
  const raw = window.location.hash.replace(/^#/, '');
  return raw.length > 0 ? raw : '/';
}
