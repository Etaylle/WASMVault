import { describe, expect, it } from 'vitest';

import {
  TELEMETRY_CSV_HEADER,
  toTelemetryCsv,
  toTelemetrySessionsCsv,
} from '../../src/persistence/telemetryExport';

const entries = [
  {
    id: 'e1',
    sessionId: 'session-A',
    timestamp: 1_700_000_000_000,
    action: 'upload' as const,
    algorithm: 'sha256',
    engine: 'js' as const,
    inputSize: 1024,
    durationMs: 2.5,
  },
  {
    id: 'e2',
    sessionId: 'session-A',
    timestamp: 1_700_000_001_000,
    action: 'filter' as const,
    algorithm: 'gaussianBlur',
    engine: 'wasm' as const,
    inputSize: 4096,
    durationMs: 18.2,
  },
];

describe('toTelemetryCsv', () => {
  it('emits the declared header as the first line', () => {
    const csv = toTelemetryCsv(entries);
    expect(csv.split('\n')[0]).toBe(TELEMETRY_CSV_HEADER.join(','));
  });

  it('emits one row per entry with ISO-formatted timestamps', () => {
    const csv = toTelemetryCsv(entries);
    const lines = csv.trim().split('\n');
    expect(lines).toHaveLength(1 + entries.length);
    expect(lines[1]).toContain('2023-11-14T22:13:20.000Z');
  });

  it('escapes comma-bearing strings per RFC 4180', () => {
    const csv = toTelemetryCsv([
      {
        ...entries[0]!,
        algorithm: 'weird,algo',
      },
    ]);
    expect(csv).toContain('"weird,algo"');
  });
});

describe('toTelemetrySessionsCsv', () => {
  it('renders active sessions with an empty endedAt column', () => {
    const csv = toTelemetrySessionsCsv([
      {
        id: 'session-A',
        startedAt: 1_700_000_000_000,
        endedAt: null,
        environmentId: 'env-1',
      },
    ]);
    const row = csv.trim().split('\n')[1]!;
    expect(row.endsWith(',env-1')).toBe(true);
  });

  it('renders ended sessions with both timestamps', () => {
    const csv = toTelemetrySessionsCsv([
      {
        id: 'session-A',
        startedAt: 1_700_000_000_000,
        endedAt: 1_700_000_010_000,
        environmentId: 'env-1',
      },
    ]);
    expect(csv).toContain('2023-11-14T22:13:20.000Z');
    expect(csv).toContain('2023-11-14T22:13:30.000Z');
  });
});
