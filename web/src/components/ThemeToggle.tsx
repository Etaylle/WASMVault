import { useEffect, useState } from 'react';

/**
 * Theme toggle (Phase 17.1).
 *
 * Three-state control: `system` (default, follows `prefers-color-scheme`),
 * `light`, and `dark`. Selection is applied via `data-theme` on the
 * `<html>` element — the CSS in `theme.css` reads that attribute.
 *
 * The choice is persisted under `wasmvault-theme` in `localStorage`.
 * Missing or malformed values fall back to `system`.
 */

export type ThemePreference = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'wasmvault-theme';

function readStoredTheme(): ThemePreference {
  if (typeof window === 'undefined') return 'system';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  } catch {
    // `localStorage` is unavailable in strict-storage contexts; fall through.
  }
  return 'system';
}

function applyTheme(preference: ThemePreference): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (preference === 'system') {
    root.removeAttribute('data-theme');
    return;
  }
  root.setAttribute('data-theme', preference);
}

export function useThemePreference(): readonly [ThemePreference, (p: ThemePreference) => void] {
  const [preference, setPreference] = useState<ThemePreference>(() => readStoredTheme());

  useEffect(() => {
    applyTheme(preference);
    try {
      window.localStorage.setItem(STORAGE_KEY, preference);
    } catch {
      // No-op: writing is best-effort.
    }
  }, [preference]);

  return [preference, setPreference];
}

export function ThemeToggle() {
  const [preference, setPreference] = useThemePreference();

  const options: readonly {
    readonly value: ThemePreference;
    readonly label: string;
    readonly glyph: string;
    readonly title: string;
  }[] = [
    { value: 'light', label: 'Light', glyph: '☀', title: 'Light theme' },
    { value: 'system', label: 'System', glyph: '◐', title: 'Match system preference' },
    { value: 'dark', label: 'Dark', glyph: '☾', title: 'Dark theme' },
  ];

  return (
    <div className="theme-toggle" role="group" aria-label="Colour theme">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          aria-pressed={preference === opt.value}
          aria-label={opt.title}
          title={opt.title}
          onClick={() => setPreference(opt.value)}
        >
          <span aria-hidden="true">{opt.glyph}</span>
        </button>
      ))}
    </div>
  );
}
