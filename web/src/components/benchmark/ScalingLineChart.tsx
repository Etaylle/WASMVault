import { useMemo } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import type { ConfigResult } from '../../experiment/ExperimentController';
import type { Category } from '../../experiment/TestMatrix';
import { ENGINE_DASH, ENGINE_PALETTE } from '../../lib/palette';

import { FigureExportButtons } from './FigureExportButtons';

export interface ScalingLineChartProps {
  readonly category: Category;
  readonly algorithm: string;
  readonly configs: readonly ConfigResult[];
}

interface Row {
  readonly size: number;
  readonly js?: number;
  readonly wasm?: number;
}

/**
 * Log-log line chart showing how an algorithm's median compute scales with
 * input size, one line per engine. Only useful when the matrix includes
 * multiple sizes for the chosen algorithm — the container decides when to
 * render it.
 */
export function ScalingLineChart({ category, algorithm, configs }: ScalingLineChartProps) {
  const data = useMemo(() => buildScalingRows(configs, algorithm), [configs, algorithm]);
  if (data.length < 2) return null;
  return (
    <FigureExportButtons name={`${category}-${algorithm}-scaling`} className="chart">
      <figure data-category={category} data-algorithm={algorithm} className="chart-figure">
        <figcaption className="chart-header">
          <h3>
            {category} — {algorithm} scaling (log-log)
          </h3>
          <p className="chart-caption">
            Median compute vs. input size on log-log axes. A straight line indicates a power-law
            relationship; the slope is the complexity exponent.
          </p>
        </figcaption>
        <ResponsiveContainer width="100%" height={300}>
          <LineChart data={data} margin={{ left: 32, right: 20, top: 10, bottom: 40 }}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis
              dataKey="size"
              scale="log"
              domain={['auto', 'auto']}
              type="number"
              fontSize={11}
              label={{
                value: 'input size (log)',
                position: 'insideBottom',
                offset: -2,
                fontSize: 11,
              }}
            />
            <YAxis
              scale="log"
              domain={['auto', 'auto']}
              fontSize={11}
              label={{
                value: 'median compute ms (log)',
                angle: -90,
                position: 'insideLeft',
                fontSize: 11,
              }}
            />
            <Tooltip wrapperClassName="chart-tooltip" />
            <Legend wrapperStyle={{ paddingTop: 8 }} />
            <Line
              type="monotone"
              dataKey="js"
              stroke={ENGINE_PALETTE.js}
              strokeDasharray={ENGINE_DASH.js}
              name="JavaScript"
            />
            <Line
              type="monotone"
              dataKey="wasm"
              stroke={ENGINE_PALETTE.wasm}
              strokeDasharray={ENGINE_DASH.wasm}
              name="WebAssembly"
            />
          </LineChart>
        </ResponsiveContainer>
      </figure>
    </FigureExportButtons>
  );
}

function buildScalingRows(configs: readonly ConfigResult[], algorithm: string): Row[] {
  // Aggregate across variants by taking the median of medians at each (size, engine).
  const bySize = new Map<number, { js: number[]; wasm: number[] }>();
  for (const r of configs) {
    if (r.config.algorithm !== algorithm) continue;
    const bucket = bySize.get(r.config.size) ?? { js: [], wasm: [] };
    bucket[r.config.engine].push(r.stats.compute.median);
    bySize.set(r.config.size, bucket);
  }
  const rows: Row[] = [];
  for (const [size, { js, wasm }] of bySize) {
    const row: Row = {
      size,
      ...(js.length > 0 ? { js: medianOf(js) } : {}),
      ...(wasm.length > 0 ? { wasm: medianOf(wasm) } : {}),
    };
    rows.push(row);
  }
  return rows.sort((a, b) => a.size - b.size);
}

function medianOf(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  return n % 2 === 0 ? (sorted[n / 2 - 1]! + sorted[n / 2]!) / 2 : sorted[(n - 1) / 2]!;
}
