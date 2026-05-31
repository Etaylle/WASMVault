/**
 * Naturalistic telemetry export (Phase 13.4). Emits a CSV whose
 * filename is deliberately prefixed `usage_naturalistic-` so it never
 * collides with the benchmark `measurements.csv` / `summary.csv`
 * artifacts.
 */

import type { TelemetryEntry, TelemetrySession } from '../telemetry/types';

export const TELEMETRY_CSV_HEADER = [
  'entryId',
  'sessionId',
  'timestamp',
  'action',
  'algorithm',
  'engine',
  'inputSize',
  'durationMs',
] as const;

export function toTelemetryCsv(entries: readonly TelemetryEntry[]): string {
  const lines: string[] = [TELEMETRY_CSV_HEADER.join(',')];
  for (const e of entries) {
    lines.push(
      [
        e.id,
        e.sessionId,
        new Date(e.timestamp).toISOString(),
        e.action,
        e.algorithm,
        e.engine,
        e.inputSize,
        e.durationMs,
      ]
        .map(csvField)
        .join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}

export function toTelemetrySessionsCsv(sessions: readonly TelemetrySession[]): string {
  const lines: string[] = ['sessionId,startedAt,endedAt,environmentId'];
  for (const s of sessions) {
    lines.push(
      [
        s.id,
        new Date(s.startedAt).toISOString(),
        s.endedAt ? new Date(s.endedAt).toISOString() : '',
        s.environmentId,
      ]
        .map(csvField)
        .join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}

function csvField(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}
