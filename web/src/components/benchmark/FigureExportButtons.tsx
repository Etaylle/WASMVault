import { useCallback, useRef } from 'react';

import { exportFigure, type FigureFormat } from '../../lib/figureExport';

export interface FigureExportButtonsProps {
  /** Descriptive slug baked into the downloaded file name. */
  readonly name: string;
  /** Optional wrapper className. */
  readonly className?: string;
  readonly children: React.ReactNode;
}

const FORMATS: readonly { readonly format: FigureFormat; readonly label: string }[] = [
  { format: 'svg', label: 'SVG' },
  { format: 'png', label: 'PNG 300 dpi' },
  { format: 'pdf', label: 'PDF' },
];

/**
 * Wraps a chart and emits an export toolbar above it. The toolbar
 * serves Phase 14.1 of the refinement brief: one-click export to
 * SVG / PNG / PDF for every on-screen figure, at publication
 * resolution, with file names that encode the test configuration the
 * figure came from.
 */
export function FigureExportButtons({ name, className, children }: FigureExportButtonsProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const handleExport = useCallback(
    async (format: FigureFormat) => {
      const container = wrapperRef.current;
      if (!container) return;
      const svg =
        container.querySelector<SVGSVGElement>('svg.recharts-surface') ??
        container.querySelector<SVGSVGElement>('svg');
      if (!svg) return;
      const exported = await exportFigure(svg, format);
      triggerDownload(`wasmvault-${sanitise(name)}.${exported.extension}`, exported);
    },
    [name],
  );

  return (
    <div className={`figure-export ${className ?? ''}`.trim()} ref={wrapperRef}>
      <div className="figure-export__toolbar" role="toolbar" aria-label="Export figure">
        {FORMATS.map((f) => (
          <button
            key={f.format}
            type="button"
            onClick={() => void handleExport(f.format)}
            aria-label={`Export ${name} as ${f.label}`}
          >
            {f.label}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}

function sanitise(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
}

function triggerDownload(
  name: string,
  exported: { readonly blob: Blob; readonly mimeType: string },
): void {
  const url = URL.createObjectURL(exported.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
