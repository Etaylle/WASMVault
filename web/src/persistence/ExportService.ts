import { SCHEMA_VERSION, type SavedRun, type StoredConfigResult } from './schemas';

export const MEASUREMENTS_CSV_HEADER = [
  'runId',
  'timestamp',
  'environmentId',
  'configId',
  'category',
  'algorithm',
  'size',
  'variant',
  'engine',
  'iteration',
  'transferInMs',
  'computeMs',
  'transferOutMs',
  'heapBefore',
  'heapAfter',
  'peakHeap',
  'wasmMemoryBytes',
  'wasmMemoryGrowth',
  'gcDuring',
  'isOutlier',
] as const;

export const SUMMARY_CSV_HEADER = [
  'runId',
  'configId',
  'category',
  'algorithm',
  'size',
  'variant',
  'engine',
  'n',
  'mean_computeMs',
  'median_computeMs',
  'stdDev_computeMs',
  'p50_computeMs',
  'p95_computeMs',
  'p99_computeMs',
  'ci95_lo_computeMs',
  'ci95_hi_computeMs',
  'mean_transferInMs',
  'mean_transferOutMs',
  'median_peakHeapBytes',
  'p95_peakHeapBytes',
  'median_wasmMemoryBytes',
  'p95_wasmMemoryBytes',
  'parityStatus',
  'status',
  'outputHash',
  'error',
] as const;

/**
 * JSON bundle is the full-reproducibility artifact — environment, matrix
 * snapshot, configs, and every measurement iteration. The `schemaVersion`
 * field guards against silent format drift between thesis draft and review.
 */
export function toJsonBundle(run: SavedRun): string {
  return JSON.stringify({ schemaVersion: SCHEMA_VERSION, ...run }, null, 2);
}

/** Per-measurement CSV for tail-latency plots (pandas / R / matplotlib). */
export function toMeasurementsCsv(run: SavedRun): string {
  const timestamp = new Date(run.run.createdAt).toISOString();
  const environmentId = run.environment.id;
  const configs = new Map<string, StoredConfigResult>();
  for (const cfg of run.configs) configs.set(cfg.configId, cfg);

  const lines: string[] = [MEASUREMENTS_CSV_HEADER.join(',')];
  for (const m of run.measurements) {
    const cfg = configs.get(m.configId);
    if (!cfg) continue;
    const isOutlier = cfg.outlierFlags[m.iteration] ?? false;
    lines.push(
      [
        m.runId,
        timestamp,
        environmentId,
        m.configId,
        cfg.config.category,
        cfg.config.algorithm,
        cfg.config.size,
        cfg.config.variant,
        cfg.config.engine,
        m.iteration,
        m.transferInMs,
        m.computeMs,
        m.transferOutMs,
        m.heapBefore ?? '',
        m.heapAfter ?? '',
        m.peakHeap ?? '',
        m.wasmMemoryBytes ?? '',
        m.wasmMemoryGrowth ?? '',
        m.gcDuring ?? '',
        isOutlier,
      ]
        .map(csvField)
        .join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}

/** Per-config summary CSV: aggregated stats, parity, status. */
export function toSummaryCsv(run: SavedRun): string {
  const lines: string[] = [SUMMARY_CSV_HEADER.join(',')];
  for (const cfg of run.configs) {
    const c = cfg.stats.compute;
    lines.push(
      [
        cfg.runId,
        cfg.configId,
        cfg.config.category,
        cfg.config.algorithm,
        cfg.config.size,
        cfg.config.variant,
        cfg.config.engine,
        c.n,
        c.mean,
        c.median,
        c.stdDev,
        c.p50,
        c.p95,
        c.p99,
        c.ci95[0],
        c.ci95[1],
        cfg.stats.transferIn.mean,
        cfg.stats.transferOut.mean,
        cfg.stats.peakHeapBytes?.median ?? '',
        cfg.stats.peakHeapBytes?.p95 ?? '',
        cfg.stats.wasmMemoryBytes?.median ?? '',
        cfg.stats.wasmMemoryBytes?.p95 ?? '',
        cfg.parityStatus,
        cfg.status,
        cfg.outputHash,
        cfg.error ?? '',
      ]
        .map(csvField)
        .join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}

/** RFC-4180 CSV field escape: quote + double inner quotes when necessary. */
function csvField(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}
