import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

/**
 * One-time route hint (Phase 17.7).
 *
 * Renders a dismissible banner the first time the user lands on a
 * given route. Each hint has its own storage key; dismissal is
 * persisted in `localStorage` under `wasmvault-hint-<id>` so the
 * banner never re-appears on that browser profile.
 *
 * Hints are opinionated and short — they point the user at the
 * controls that are easy to miss, not everything on the page.
 */

export interface RouteHintProps {
  readonly id: string;
  readonly children: ReactNode;
}

function storageKey(id: string): string {
  return `wasmvault-hint-${id}`;
}

function isDismissed(id: string): boolean {
  try {
    return window.localStorage.getItem(storageKey(id)) === '1';
  } catch {
    return false;
  }
}

export function RouteHint({ id, children }: RouteHintProps) {
  const [visible, setVisible] = useState(() => !isDismissed(id));

  useEffect(() => {
    setVisible(!isDismissed(id));
  }, [id]);

  if (!visible) return null;

  const dismiss = (): void => {
    try {
      window.localStorage.setItem(storageKey(id), '1');
    } catch {
      // Storage is best-effort.
    }
    setVisible(false);
  };

  return (
    <div className="route-hint alert alert--info" role="note">
      <div className="route-hint__body">{children}</div>
      <button
        type="button"
        className="btn btn--ghost btn--sm"
        onClick={dismiss}
        aria-label="Dismiss hint"
      >
        Got it
      </button>
    </div>
  );
}
