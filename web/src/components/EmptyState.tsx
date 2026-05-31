import type { ReactNode } from 'react';

/**
 * Empty-state cell (Phase 17.4).
 *
 * One-line headline, optional supporting paragraph, optional action
 * slot for a call-to-action button. Renders inside a subtle card so
 * the emptiness feels like a deliberate state, not a broken page.
 */

export interface EmptyStateProps {
  readonly title: string;
  readonly description?: ReactNode;
  readonly action?: ReactNode;
  readonly glyph?: string;
  readonly className?: string;
}

export function EmptyState({ title, description, action, glyph, className }: EmptyStateProps) {
  return (
    <div className={`empty-state ${className ?? ''}`.trim()}>
      {glyph && (
        <span className="empty-state__glyph" aria-hidden="true">
          {glyph}
        </span>
      )}
      <p className="empty-state__title">{title}</p>
      {description && <p className="empty-state__description">{description}</p>}
      {action && <div className="empty-state__action">{action}</div>}
    </div>
  );
}
