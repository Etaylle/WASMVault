import type { ReactNode } from 'react';

import { parseRoute } from '../router/routes';
import { useHashRoute } from '../router/useHashRoute';

import { KeyboardHelp } from './KeyboardHelp';
import { ThemeToggle } from './ThemeToggle';

/**
 * Shared application top bar (Phase 17.1).
 *
 * Single source of truth for the app's global navigation: title +
 * primary nav links + optional per-view chrome (engine toggle,
 * telemetry toggle) + theme switch. The component sets
 * `aria-current="page"` on the link matching the active route so both
 * screen readers and CSS can highlight it without each view having to
 * re-derive the current route.
 */

export interface TopBarProps {
  readonly title: string;
  /** View-specific controls rendered between the nav and the theme toggle. */
  readonly children?: ReactNode;
}

export function TopBar({ title, children }: TopBarProps) {
  const hash = useHashRoute();
  const route = parseRoute(hash);
  const onBenchmark = route.kind === 'benchmark' || route.kind === 'replay';
  const onFiles = route.kind === 'files';

  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <header className="top-bar">
        <h1>{title}</h1>
        <nav aria-label="Primary">
          <a href="#/" aria-current={onFiles ? 'page' : undefined}>
            Files
          </a>
          <a href="#/benchmark" aria-current={onBenchmark ? 'page' : undefined}>
            Benchmark
          </a>
        </nav>
        {children}
        <KeyboardHelp />
        <ThemeToggle />
      </header>
    </>
  );
}
