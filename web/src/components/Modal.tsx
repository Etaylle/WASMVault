import { useCallback, useEffect, useId, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';

/**
 * Accessible modal shell (Phase 17.2).
 *
 * Guarantees WCAG 2.1 AA dialog semantics:
 *   - `role="dialog"` + `aria-modal="true"` + `aria-labelledby` pointing
 *     at the title element.
 *   - Escape-key closes the dialog.
 *   - Focus trap: Tab / Shift-Tab cycle inside the panel.
 *   - On open, moves focus to the first tabbable element in the panel.
 *   - On close, restores focus to the element that opened the dialog.
 *   - Locks page scroll while open.
 *   - Clicking the overlay closes the dialog (opt-out via
 *     `dismissOnOverlay={false}` for destructive or mandatory dialogs).
 *
 * Visual styling comes from the shared `.modal-overlay` / `.modal-panel`
 * classes in `App.css`; this component carries behaviour only.
 */

export interface ModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly children: ReactNode;
  /** Footer slot for primary + secondary action buttons. */
  readonly actions?: ReactNode;
  /** Render an `×` close button in the top-right. Defaults to true. */
  readonly showCloseButton?: boolean;
  /** Close when the overlay (outside the panel) is clicked. Default true. */
  readonly dismissOnOverlay?: boolean;
  /** Extra class names for the panel, e.g. for width overrides. */
  readonly panelClassName?: string;
  /** Optional extra id suffix for callers that have more than one modal. */
  readonly titleId?: string;
}

const TABBABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export function Modal({
  open,
  onClose,
  title,
  children,
  actions,
  showCloseButton = true,
  dismissOnOverlay = true,
  panelClassName,
  titleId,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const generatedId = useId();
  const headingId = titleId ?? `modal-title-${generatedId}`;

  useLayoutEffect(() => {
    if (!open) return;
    // Remember who opened us so we can restore focus later.
    previousFocus.current = document.activeElement as HTMLElement | null;
    // Lock body scroll — mirrors what every production dialog does.
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus.current?.focus?.();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // Defer one frame so the panel is in the DOM before we query focusables.
    const frame = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const focusables = panel.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR);
      if (focusables.length > 0) {
        focusables[0]!.focus();
      } else {
        panel.focus();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const panel = panelRef.current;
      if (!panel) return;
      const focusables = Array.from(panel.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR)).filter(
        (el) => !el.hasAttribute('disabled') && el.tabIndex !== -1,
      );
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      const active = document.activeElement as HTMLElement | null;
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    },
    [onClose],
  );

  if (!open) return null;

  return (
    <div
      className="modal-overlay"
      onClick={(event) => {
        if (!dismissOnOverlay) return;
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
      role="presentation"
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className={`modal-panel ${panelClassName ?? ''}`.trim()}
        tabIndex={-1}
      >
        {showCloseButton && (
          <button type="button" className="modal-close" aria-label="Close dialog" onClick={onClose}>
            <span aria-hidden="true">×</span>
          </button>
        )}
        <h2 id={headingId}>{title}</h2>
        <div className="modal-body">{children}</div>
        {actions && <div className="modal-actions">{actions}</div>}
      </div>
    </div>
  );
}
