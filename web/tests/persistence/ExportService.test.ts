import { describe, expect, it } from 'vitest';

import {
  MEASUREMENTS_CSV_HEADER,
  SUMMARY_CSV_HEADER,
  toJsonBundle,
  toMeasurementsCsv,
  toSummaryCsv,
} from '../../src/persistence/ExportService';
import { SCHEMA_VERSION, type SavedRun } from '../../src/persistence/schemas';
import { makeFakeSavedRun } from '../helpers/fakeRun';

describe('toJsonBundle', () => {
  it('includes schemaVersion and all SavedRun fields', () => {
    const run = makeFakeSavedRun();
    const json = toJsonBundle(run);
    const parsed = JSON.parse(json);
    expect(parsed.schemaVersion).toBe(SCHEMA_VERSION);
    expect(parsed.run.id).toBe(run.run.id);
    expect(parsed.environment.id).toBe(run.environment.id);
    expect(parsed.configs).toHaveLength(run.configs.length);
    expect(parsed.measurements).toHaveLength(run.measurements.length);
  });

  it('pretty-prints with 2-space indent (for reviewer readability)', () => {
    const json = toJsonBundle(makeFakeSavedRun());
    expect(json).toContain('\n  ');
  });

  it('is round-trippable', () => {
    const run = makeFakeSavedRun();
    const parsed = JSON.parse(toJsonBundle(run));
    expect(parsed.run).toEqual(run.run);
    expect(parsed.configs).toEqual(run.configs);
    expect(parsed.measurements).toEqual(run.measurements);
  });
});

describe('toMeasurementsCsv', () => {
  it('starts with the full header row', () => {
    const run = makeFakeSavedRun();
    const csv = toMeasurementsCsv(run);
    expect(csv.split('\n')[0]).toBe(MEASUREMENTS_CSV_HEADER.join(','));
  });

  it('produces one row per measurement + header + trailing newline', () => {
    const run = makeFakeSavedRun({
      configs: [
        { id: 'sort:quicksort:1024:random:js', measureCount: 3 },
        { id: 'sort:quicksort:1024:random:wasm', measureCount: 3 },
      ],
    });
    const csv = toMeasurementsCsv(run);
    const lines = csv.split('\n');
    // 1 header + 6 rows + trailing '' after final \n
    expect(lines).toHaveLength(8);
    expect(lines[lines.length - 1]).toBe('');
  });

  it('includes ISO-8601 timestamp derived from run.createdAt', () => {
    const run = makeFakeSavedRun({ createdAt: 1_700_000_000_000 });
    const csv = toMeasurementsCsv(run);
    const firstRow = csv.split('\n')[1]!.split(',');
    expect(firstRow[1]).toBe(new Date(1_700_000_000_000).toISOString());
  });

  it('renders null heap values as empty string', () => {
    const csv = toMeasurementsCsv(makeFakeSavedRun());
    const firstRow = csv.split('\n')[1]!.split(',');
    // heapBefore at index 13, heapAfter at 14, peakHeap at 15
    expect(firstRow[13]).toBe('');
    expect(firstRow[14]).toBe('');
    expect(firstRow[15]).toBe('');
  });

  it('quotes + escapes fields containing commas or quotes', () => {
    const run = makeFakeSavedRun();
    // Inject a config whose variant has a comma.
    const nasty = structuredClone(run) as SavedRun;
    (nasty.configs[0] as { config: { variant: string } }).config.variant = 'has,comma';
    const csv = toMeasurementsCsv(nasty);
    expect(csv).toContain('"has,comma"');

    const quoty = structuredClone(run) as SavedRun;
    (quoty.configs[0] as { config: { variant: string } }).config.variant = 'has"quote';
    expect(toMeasurementsCsv(quoty)).toContain('"has""quote"');
  });

  it('uses LF line endings only (no CRLF)', () => {
    const csv = toMeasurementsCsv(makeFakeSavedRun());
    expect(csv.includes('\r')).toBe(false);
  });
});

describe('toSummaryCsv', () => {
  it('starts with the full header row', () => {
    const csv = toSummaryCsv(makeFakeSavedRun());
    expect(csv.split('\n')[0]).toBe(SUMMARY_CSV_HEADER.join(','));
  });

  it('has one row per config + header + trailing newline', () => {
    const run = makeFakeSavedRun({
      configs: [
        { id: 'a', measureCount: 5 },
        { id: 'b', measureCount: 5 },
        { id: 'c', measureCount: 5 },
      ],
    });
    const csv = toSummaryCsv(run);
    const lines = csv.split('\n');
    // 1 header + 3 rows + trailing empty (after final \n)
    expect(lines).toHaveLength(5);
  });

  it('includes the outputHash and parityStatus', () => {
    const run = makeFakeSavedRun();
    const csv = toSummaryCsv(run);
    expect(csv).toContain('ab'.repeat(32));
    expect(csv).toContain('ok');
  });

  it('leaves error column empty when no error set', () => {
    const csv = toSummaryCsv(makeFakeSavedRun());
    const row = csv.split('\n')[1]!;
    // Error is the last column.
    expect(row.endsWith(',')).toBe(true);
  });
});
