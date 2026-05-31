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
import { ENGINE_PALETTE, OKABE_ITO } from '../../lib/palette';

import { FigureExportButtons } from './FigureExportButtons';

export interface CategoryMemoryBarChartProps {
  readonly category: Category;
  readonly configs: readonly ConfigResult[];
}

interface Row {
  label: string;
  jsPeak?: number;
  wasmPeak?: number;
  wasmLinear?: number;
}

/**
 * Memory analog to `CategoryBarChart`: per parity group, one bar
 * per engine for the median peak JS heap, plus a third bar for the
 * Wasm linear-memory median on the Wasm side. Dropped automatically
 * when no group carries any non-null memory sample (typical on
 * Firefox / Safari).
 */
export function CategoryMemoryBarChart({ category, configs }: CategoryMemoryBarChartProps) {
  const data = useMemo(() => groupRowsForMemory(configs), [configs]);
  if (data.length === 0) return null;
  return (
    <FigureExportButtons name={`${category}-memory-bar`} className="chart">
      <figure data-category={category} className="chart-figure">
        <figcaption className="chart-header">
          <h3>{category} — median peak memory (bytes)</h3>
          <p className="chart-caption">
            Three bars per parity group: JS peak heap (Chromium-only), Wasm peak heap, Wasm linear
            memory. A fair total-memory comparison on the Wasm side adds{' '}
            <em>JS heap + Wasm linear</em>; the two allocations are independent (Methodology §12f).
          </p>
        </figcaption>
        <ResponsiveContainer width="100%" height={320}>
          <BarChart data={data} margin={{ left: 32, right: 20, top: 10, bottom: 60 }}>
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
                value: 'median peak memory (bytes)',
                angle: -90,
                position: 'insideLeft',
                fontSize: 11,
              }}
            />
            <Tooltip wrapperClassName="chart-tooltip" />
            <Legend wrapperStyle={{ paddingTop: 8 }} />
            <Bar dataKey="jsPeak" fill={ENGINE_PALETTE.js} name="JS peak heap" />
            <Bar dataKey="wasmPeak" fill={ENGINE_PALETTE.wasm} name="Wasm peak heap" />
            <Bar dataKey="wasmLinear" fill={OKABE_ITO.blue} name="Wasm linear memory" />
          </BarChart>
        </ResponsiveContainer>
      </figure>
    </FigureExportButtons>
  );
}

function groupRowsForMemory(configs: readonly ConfigResult[]): Row[] {
  const grouped = new Map<string, Row & { hasAny: boolean }>();
  for (const r of configs) {
    const key = `${r.config.algorithm}|${r.config.size}|${r.config.variant}`;
    const label = `${r.config.algorithm}\n${r.config.size} · ${r.config.variant}`;
    const existing = grouped.get(key) ?? { label, hasAny: false };
    const peakStats = r.stats.peakHeapBytes;
    const wasmStats = r.stats.wasmMemoryBytes;
    const merged: Row & { hasAny: boolean } = { ...existing };
    if (peakStats !== null) {
      if (r.config.engine === 'js') merged.jsPeak = peakStats.median;
      else merged.wasmPeak = peakStats.median;
      merged.hasAny = true;
    }
    if (wasmStats !== null && r.config.engine === 'wasm') {
      merged.wasmLinear = wasmStats.median;
      merged.hasAny = true;
    }
    grouped.set(key, merged);
  }
  const out: Row[] = [];
  for (const row of grouped.values()) {
    if (!row.hasAny) continue;
    const plain: Row = { label: row.label };
    if (row.jsPeak !== undefined) plain.jsPeak = row.jsPeak;
    if (row.wasmPeak !== undefined) plain.wasmPeak = row.wasmPeak;
    if (row.wasmLinear !== undefined) plain.wasmLinear = row.wasmLinear;
    out.push(plain);
  }
  return out.sort((a, b) => a.label.localeCompare(b.label));
}
