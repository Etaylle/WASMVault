import { useMemo } from 'react';

import type { ConfigResult, ExperimentResults } from '../../experiment/ExperimentController';
import type { Category } from '../../experiment/TestMatrix';

import { CategoryBarChart } from './CategoryBarChart';
import { CategoryMemoryBarChart } from './CategoryMemoryBarChart';
import { GroupComparisonTable } from './GroupComparisonTable';
import { MemoryComparisonTable } from './MemoryComparisonTable';
import { ResultsTable } from './ResultsTable';
import { ScalingLineChart } from './ScalingLineChart';

export interface ResultsPanelProps {
  readonly results: ExperimentResults;
}

export function ResultsPanel({ results }: ResultsPanelProps) {
  const rows = useMemo(() => Array.from(results.configs.values()), [results]);
  const byCategory = useMemo(() => groupByCategory(rows), [rows]);

  return (
    <section className="results-panel">
      <h2>Results</h2>
      <GroupComparisonTable comparisons={results.groupComparisons} />
      <MemoryComparisonTable comparisons={results.groupComparisons} />
      {(['image', 'sort', 'hash', 'numerical'] as Category[]).map((cat) => {
        const bucket = byCategory.get(cat);
        if (!bucket || bucket.length === 0) return null;
        const algorithms = Array.from(new Set(bucket.map((r) => r.config.algorithm)));
        return (
          <div key={cat} className="category-block">
            <CategoryBarChart category={cat} configs={bucket} />
            <CategoryMemoryBarChart category={cat} configs={bucket} />
            {algorithms.map((algo) => (
              <ScalingLineChart key={algo} category={cat} algorithm={algo} configs={bucket} />
            ))}
          </div>
        );
      })}
      <ResultsTable results={results} />
    </section>
  );
}

function groupByCategory(rows: readonly ConfigResult[]): Map<Category, ConfigResult[]> {
  const map = new Map<Category, ConfigResult[]>();
  for (const r of rows) {
    const list = map.get(r.config.category) ?? [];
    list.push(r);
    map.set(r.config.category, list);
  }
  return map;
}
