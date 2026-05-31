import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import type { ConfigResult } from '../../experiment/ExperimentController';
import type { Category } from '../../experiment/TestMatrix';
import { ENGINE_PALETTE } from '../../lib/palette';

import { FigureExportButtons } from './FigureExportButtons';

export interface CategoryBarChartProps {
  readonly category: Category;
  readonly configs: readonly ConfigResult[];
}

interface Row {
  readonly label: string;
  readonly js?: number;
  readonly wasm?: number;
}

/**
 * Bar chart comparing JS vs Wasm median compute time per `(algorithm, size,
 * variant)` group within one category. Non-log y-axis — small bars get hidden
 * on big scales, which is a known readability trade-off; see
 * `ScalingLineChart` for size-scaling views.
 */
export function CategoryBarChart({ category, configs }: CategoryBarChartProps) {
  const data = useMemo(() => groupByGroupKey(configs), [configs]);
  if (data.length === 0) return null;
  return (
    <FigureExportButtons name={`${category}-bar`} className="chart">
      <figure data-category={category} className="chart-figure">
        <figcaption className="chart-header">
          <h3>{category} — median compute (ms)</h3>
          <p className="chart-caption">
            Per <em>(algorithm, size, variant)</em> group: median compute over 30 measurement runs
            (100 when median &lt; 1&nbsp;ms), one bar per engine. Lower is faster.
          </p>
        </figcaption>
        <ResponsiveContainer width="100%" height={320}>
          <BarChart data={data} margin={{ left: 28, right: 20, top: 10, bottom: 60 }}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis
              dataKey="label"
              angle={-30}
              textAnchor="end"
              height={80}
              interval={0}
              fontSize={11}
              label={{
                value: 'algorithm · size · variant',
                position: 'insideBottom',
                offset: -2,
                fontSize: 11,
              }}
            />
            <YAxis
              fontSize={11}
              label={{
                value: 'median compute (ms)',
                angle: -90,
                position: 'insideLeft',
                fontSize: 11,
              }}
            />
            <Tooltip wrapperClassName="chart-tooltip" />
            <Legend wrapperStyle={{ paddingTop: 8 }} />
            <Bar dataKey="js" fill={ENGINE_PALETTE.js} name="JavaScript" />
            <Bar dataKey="wasm" fill={ENGINE_PALETTE.wasm} name="WebAssembly" />
          </BarChart>
        </ResponsiveContainer>
      </figure>
    </FigureExportButtons>
  );
}

function groupByGroupKey(configs: readonly ConfigResult[]): Row[] {
  const grouped = new Map<string, Row>();
  for (const r of configs) {
    const key = `${r.config.algorithm}|${r.config.size}|${r.config.variant}`;
    const label = `${r.config.algorithm}\n${r.config.size} · ${r.config.variant}`;
    const existing = grouped.get(key) ?? { label };
    const median = r.stats.compute.median;
    grouped.set(key, {
      ...existing,
      ...(r.config.engine === 'js' ? { js: median } : { wasm: median }),
    });
  }
  return [...grouped.values()].sort((a, b) => a.label.localeCompare(b.label));
}
