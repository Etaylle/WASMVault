import type { ShapiroWilkResult } from '../../experiment/Statistics';
import { interpretShapiroWilk } from '../../lib/interpretations';

export interface NormalityBadgeProps {
  readonly result: ShapiroWilkResult | null;
}

/**
 * Tiny visual indicator for Shapiro-Wilk normality per config
 * (Phase 12.4). The disk colour encodes the p-value band — green =
 * consistent with normal, yellow = borderline, red = distribution
 * clearly non-normal. Tooltip carries the numeric W + p values.
 */
export function NormalityBadge({ result }: NormalityBadgeProps) {
  if (!result || Number.isNaN(result.pValue)) {
    return (
      <span className="normality-badge normality-badge--unknown" aria-label="normality unknown">
        ·
      </span>
    );
  }
  const p = result.pValue;
  const tone: 'ok' | 'borderline' | 'bad' = p > 0.1 ? 'ok' : p > 0.05 ? 'borderline' : 'bad';
  const label = interpretShapiroWilk(result.w, p);
  const glyph = tone === 'ok' ? '●' : tone === 'borderline' ? '◐' : '○';
  return (
    <span className={`normality-badge normality-badge--${tone}`} aria-label={label} title={label}>
      {glyph}
    </span>
  );
}
