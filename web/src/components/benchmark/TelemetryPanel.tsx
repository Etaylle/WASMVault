import { useMemo } from 'react';

import { useTelemetry } from '../../context/TelemetryContext';
import { toTelemetryCsv } from '../../persistence/telemetryExport';
import type { TelemetryEntry } from '../../telemetry/types';
import { EmptyState } from '../EmptyState';

/**
 * Dashboard panel for naturalistic telemetry (Phase 13). Lives on a
 * dedicated tab — never mixed with controlled-benchmark visualisations
 * so the thesis maintains a clear separation between modalities.
 */
export function TelemetryPanel() {
  const { status, entries, sessions, revokeAndClear, deleteEntry } = useTelemetry();
  const perAction = useMemo(() => summariseByAction(entries), [entries]);

  const exportCsv = (): void => {
    const body = toTelemetryCsv(entries);
    const blob = new Blob([body], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `usage_naturalistic-${Date.now()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="telemetry-panel" aria-labelledby="telemetry-heading">
      <div className="telemetry-banner" role="note">
        <strong>Naturalistic data — plausibility check only.</strong>
        <p>
          Single-shot measurements from real usage, one researcher, no warm-up, no statistical
          repetition. <em>Not a replacement for the controlled benchmarks on the other tab.</em>
          Results are used exclusively as a triangulation aid per `METHODOLOGY.md §Naturalistic`.
        </p>
      </div>

      <h2 id="telemetry-heading">Observation log</h2>
      <p>
        Consent: {status.consentGranted ? 'granted' : 'not granted'} · enabled:{' '}
        {status.enabled ? 'yes' : 'no'} · entries: {status.entryCount} · sessions: {sessions.length}
      </p>

      {entries.length === 0 && (
        <EmptyState
          glyph="👁"
          title="No naturalistic observations recorded yet"
          description="Enable observation mode in the Files view, then use the file manager as you normally would — each upload, filter, or sort emits a single-shot timing here."
        />
      )}

      {entries.length > 0 && (
        <>
          <h3>Per-action summary</h3>
          <table className="telemetry-summary">
            <thead>
              <tr>
                <th>Action</th>
                <th>Algorithm</th>
                <th>Engine</th>
                <th>Count</th>
                <th>Median (ms)</th>
                <th>Mean (ms)</th>
              </tr>
            </thead>
            <tbody>
              {perAction.map((row) => (
                <tr key={`${row.action}|${row.algorithm}|${row.engine}`}>
                  <td>{row.action}</td>
                  <td>{row.algorithm}</td>
                  <td>{row.engine}</td>
                  <td>{row.count}</td>
                  <td>{row.median.toFixed(3)}</td>
                  <td>{row.mean.toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h3>Entries</h3>
          <div className="telemetry-actions">
            <button type="button" className="btn btn--primary" onClick={exportCsv}>
              Export CSV (usage_naturalistic)
            </button>
            <button type="button" className="btn btn--danger" onClick={() => void revokeAndClear()}>
              Revoke &amp; delete all
            </button>
          </div>
          <table className="telemetry-entries">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Session</th>
                <th>Action</th>
                <th>Algorithm</th>
                <th>Engine</th>
                <th>Input</th>
                <th>Duration (ms)</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id}>
                  <td>{new Date(e.timestamp).toISOString()}</td>
                  <td title={e.sessionId}>{e.sessionId.slice(0, 8)}</td>
                  <td>{e.action}</td>
                  <td>{e.algorithm}</td>
                  <td>{e.engine}</td>
                  <td>{e.inputSize}</td>
                  <td>{e.durationMs.toFixed(3)}</td>
                  <td>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => void deleteEntry(e.id)}
                      aria-label={`Delete observation from ${new Date(e.timestamp).toISOString()}`}
                    >
                      delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}

interface SummaryRow {
  readonly action: TelemetryEntry['action'];
  readonly algorithm: string;
  readonly engine: TelemetryEntry['engine'];
  readonly count: number;
  readonly median: number;
  readonly mean: number;
}

function summariseByAction(entries: readonly TelemetryEntry[]): SummaryRow[] {
  const groups = new Map<string, TelemetryEntry[]>();
  for (const e of entries) {
    const key = `${e.action}|${e.algorithm}|${e.engine}`;
    const list = groups.get(key) ?? [];
    list.push(e);
    groups.set(key, list);
  }
  const rows: SummaryRow[] = [];
  for (const list of groups.values()) {
    const durations = list.map((e) => e.durationMs).sort((a, b) => a - b);
    const n = durations.length;
    const median =
      n % 2 === 0 ? (durations[n / 2 - 1]! + durations[n / 2]!) / 2 : durations[(n - 1) / 2]!;
    const mean = durations.reduce((s, v) => s + v, 0) / n;
    const first = list[0]!;
    rows.push({
      action: first.action,
      algorithm: first.algorithm,
      engine: first.engine,
      count: n,
      median,
      mean,
    });
  }
  return rows.sort(
    (a, b) =>
      a.action.localeCompare(b.action) ||
      a.algorithm.localeCompare(b.algorithm) ||
      a.engine.localeCompare(b.engine),
  );
}
