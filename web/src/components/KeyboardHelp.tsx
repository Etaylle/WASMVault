import { useEffect, useState } from 'react';

import { Modal } from './Modal';

/**
 * Keyboard-help overlay (Phase 17.7).
 *
 * Listens globally for the `?` key and opens a modal listing every
 * keyboard shortcut the app responds to. Typing into an input /
 * textarea is exempt — the listener inspects the active element and
 * bails when focus is inside a text field, so "?" in a search box
 * still reaches the field.
 *
 * The overlay also renders a small pill in the top-right of the page
 * (visible only to keyboard users who tab to it) so discoverability
 * does not depend on reading documentation.
 */

type Shortcut = { readonly keys: readonly string[]; readonly description: string };

const SHORTCUTS: readonly Shortcut[] = [
  { keys: ['?'], description: 'Open this shortcut reference' },
  { keys: ['Esc'], description: 'Close any open dialog' },
  { keys: ['Tab', 'Shift+Tab'], description: 'Move focus between interactive elements' },
  {
    keys: ['Enter', 'Space'],
    description: 'Activate the focused button / toggle',
  },
  {
    keys: ['Skip link'],
    description: 'Tab once on page load — "Skip to main content" jumps past the navigation',
  },
];

function isEditable(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
  return false;
}

export function KeyboardHelp() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== '?' || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditable(document.activeElement)) return;
      event.preventDefault();
      setOpen((prev) => !prev);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      <button
        type="button"
        className="keyboard-help-trigger"
        onClick={() => setOpen(true)}
        aria-label="Open keyboard shortcuts (press ?)"
        title="Keyboard shortcuts (?)"
      >
        <span aria-hidden="true">?</span>
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Keyboard shortcuts"
        actions={
          <button type="button" className="btn btn--primary" onClick={() => setOpen(false)}>
            Close
          </button>
        }
      >
        <p>
          The dashboard is keyboard-navigable throughout. These shortcuts work anywhere outside text
          inputs.
        </p>
        <table className="keyboard-help-table">
          <thead>
            <tr>
              <th scope="col">Keys</th>
              <th scope="col">Action</th>
            </tr>
          </thead>
          <tbody>
            {SHORTCUTS.map((s) => (
              <tr key={s.description}>
                <td>
                  {s.keys.map((k, i) => (
                    <span key={k}>
                      <kbd>{k}</kbd>
                      {i < s.keys.length - 1 && ' / '}
                    </span>
                  ))}
                </td>
                <td>{s.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="keyboard-help-footnote">
          Column meanings and statistical conventions are documented in <code>METHODOLOGY.md</code>
          at the repository root. After a run, the <strong>Data appendix (Markdown)</strong> export
          button snapshots the relevant sections for that specific run.
        </p>
      </Modal>
    </>
  );
}
