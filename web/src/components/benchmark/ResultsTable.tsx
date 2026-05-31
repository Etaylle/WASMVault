import { Fragment, useMemo, useState } from 'react';

import type { ConfigResult, ExperimentResults } from '../../experiment/ExperimentController';
import { formatMemoryBytes } from '../../lib/formatBytes';
import { interpretBCaCi } from '../../lib/interpretations';

import { KdePlot } from './KdePlot';
import { NormalityBadge } from './NormalityBadge';

type SortKey =
  | 'id'
  | 'category'
  | 'algorithm'
  | 'engine'
  | 'size'
  | 'mean'
  | 'median'
  | 'p95'
  | 'p99'
  | 'parity';

type Direction = 'asc' | 'desc';

export interface ResultsTableProps {
  readonly results: ExperimentResults;
}

export function ResultsTable({ results }: ResultsTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>('id');
  const [direction, setDirection] = useState<Direction>('asc');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const rows = useMemo(() => Array.from(results.configs.values()), [results]);
  const sorted = useMemo(() => {
    const sign = direction === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => compareRow(a, b, sortKey) * sign);
  }, [rows, sortKey, direction]);

  const header = (key: SortKey, label: string) => (
    <th
      scope="col"
      aria-sort={sortKey === key ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <button
        type="button"
        onClick={() => {
          if (sortKey === key) setDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
          else {
            setSortKey(key);
            setDirection('asc');
          }
        }}
        aria-label={`Sort by ${label}`}
      >
        {label}
        {sortKey === key ? (direction === 'asc' ? ' ▲' : ' ▼') : ''}
      </button>
    </th>
  );

  return (
    <div className="results-table">
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {header('id', 'Config')}
              {header('category', 'Category')}
              {header('algorithm', 'Algorithm')}
              {header('engine', 'Engine')}
              {header('size', 'Size')}
              <th scope="col">Variant</th>
              <th scope="col">n</th>
              {header('mean', 'Mean ms')}
              {header('median', 'Median ms')}
              {header('p95', 'p95 ms')}
              {header('p99', 'p99 ms')}
              <th scope="col">CI95 (BCa)</th>
              <th scope="col" title="Median peak JS heap (Chromium only)">
                Peak heap
              </th>
              <th scope="col" title="Median total Wasm linear memory (Wasm configs only)">
                Wasm mem
              </th>
              <th scope="col" title="Shapiro-Wilk normality">
                Norm.
              </th>
              {header('parity', 'Parity')}
              <th scope="col">Status</th>
              <th scope="col">Detail</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => {
              const expanded = expandedId === r.config.id;
              const samples = r.measurements.map((m) => m.timings.computeMs);
              return (
                <Fragment key={r.config.id}>
                  <tr className={`parity-${r.parityStatus}`}>
                    <td title={r.config.id}>{r.config.id}</td>
                    <td>{r.config.category}</td>
                    <td>{r.config.algorithm}</td>
                    <td>{r.config.engine}</td>
                    <td>{r.config.size}</td>
                    <td>{r.config.variant}</td>
                    <td>{r.stats.compute.n}</td>
                    <td>{r.stats.compute.mean.toFixed(4)}</td>
                    <td>{r.stats.compute.median.toFixed(4)}</td>
                    <td>{r.stats.compute.p95.toFixed(4)}</td>
                    <td>{r.stats.compute.p99.toFixed(4)}</td>
                    <td
                      title={interpretBCaCi(
                        r.stats.compute.median,
                        r.stats.compute.ci95[0],
                        r.stats.compute.ci95[1],
                      )}
                    >
                      [{r.stats.compute.ci95[0].toFixed(3)}, {r.stats.compute.ci95[1].toFixed(3)}]
                    </td>
                    <td>{formatMemoryBytes(r.stats.peakHeapBytes?.median ?? null)}</td>
                    <td>{formatMemoryBytes(r.stats.wasmMemoryBytes?.median ?? null)}</td>
                    <td>
                      <NormalityBadge result={r.normality} />
                    </td>
                    <td>{r.parityStatus}</td>
                    <td>{r.status}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        aria-expanded={expanded}
                        aria-label={`Toggle distribution plot for ${r.config.id}`}
                        onClick={() =>
                          setExpandedId((current) => (current === r.config.id ? null : r.config.id))
                        }
                      >
                        {expanded ? '▾' : '▸'}
                      </button>
                    </td>
                  </tr>
                  {expanded && samples.length > 0 && (
                    <tr className="kde-row">
                      <td colSpan={18}>
                        <KdePlot
                          samples={samples}
                          median={r.stats.compute.median}
                          ci95={r.stats.compute.ci95}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function compareRow(a: ConfigResult, b: ConfigResult, key: SortKey): number {
  switch (key) {
    case 'id':
      return a.config.id.localeCompare(b.config.id);
    case 'category':
      return a.config.category.localeCompare(b.config.category);
    case 'algorithm':
      return a.config.algorithm.localeCompare(b.config.algorithm);
    case 'engine':
      return a.config.engine.localeCompare(b.config.engine);
    case 'size':
      return a.config.size - b.config.size;
    case 'mean':
      return a.stats.compute.mean - b.stats.compute.mean;
    case 'median':
      return a.stats.compute.median - b.stats.compute.median;
    case 'p95':
      return a.stats.compute.p95 - b.stats.compute.p95;
    case 'p99':
      return a.stats.compute.p99 - b.stats.compute.p99;
    case 'parity':
      return a.parityStatus.localeCompare(b.parityStatus);
  }
}
