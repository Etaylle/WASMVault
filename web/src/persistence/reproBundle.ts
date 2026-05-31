/**
 * Reproducibility bundle assembler (Phase 11.3).
 *
 * Produces a byte-deterministic `.zip` blob that carries every artifact
 * a reviewer needs to reproduce the run: raw measurements, aggregated
 * summaries, environment fingerprint, code provenance, the frozen
 * methodology document, reproduction instructions, and a `manifest.txt`
 * with a SHA-256 per bundled file.
 *
 * Determinism matters because the bundle's own sha acts as the run
 * identifier in external artifacts — thesis appendix, supplementary
 * material, archival storage. Two exports of the same `SavedRun` must
 * produce the same bytes.
 */

import methodologyMarkdown from '../../../METHODOLOGY.md?raw';
import reproInstructionsMarkdown from '../../../REPRO_INSTRUCTIONS.md?raw';

import { JsHashEngine } from '../engines/hash/JsHashEngine';
import type { TelemetryEntry, TelemetrySession } from '../telemetry/types';

import { toJsonBundle, toMeasurementsCsv, toSummaryCsv } from './ExportService';
import type { SavedRun } from './schemas';
import { toTelemetryCsv, toTelemetrySessionsCsv } from './telemetryExport';
import { encodeZip, type ZipEntry } from './zip';

export interface ReproBundleInput {
  readonly run: SavedRun;
  /** Optional override — defaults to the methodology shipped with the build. */
  readonly methodology?: string;
  /** Optional override — defaults to the repro instructions shipped with the build. */
  readonly reproInstructions?: string;
  /**
   * Optional Phase-13 naturalistic-telemetry snapshot. When present,
   * the bundle adds a `telemetry/` subdirectory so readers can
   * triangulate controlled measurements against real-usage timing
   * without mixing the two into the same CSV.
   */
  readonly telemetry?: {
    readonly entries: readonly TelemetryEntry[];
    readonly sessions: readonly TelemetrySession[];
  };
}

export interface ReproBundleOutput {
  readonly bytes: Uint8Array;
  readonly fileName: string;
}

const hasher = new JsHashEngine();
const encoder = new TextEncoder();

export function buildReproBundle(input: ReproBundleInput): ReproBundleOutput {
  const methodology = input.methodology ?? methodologyMarkdown;
  const reproInstructions = input.reproInstructions ?? reproInstructionsMarkdown;
  const run = input.run;

  const files: Record<string, Uint8Array> = {
    'bundle.json': encoder.encode(toJsonBundle(run)),
    'summary.csv': encoder.encode(toSummaryCsv(run)),
    'measurements.csv': encoder.encode(toMeasurementsCsv(run)),
    'environment.json': encoder.encode(JSON.stringify(run.environment, null, 2)),
    'appVersion.json': encoder.encode(JSON.stringify(run.run.appVersion, null, 2)),
    'METHODOLOGY.md': encoder.encode(methodology),
    'REPRO_INSTRUCTIONS.md': encoder.encode(reproInstructions),
  };
  if (input.telemetry && input.telemetry.entries.length > 0) {
    files['telemetry/usage_naturalistic.csv'] = encoder.encode(
      toTelemetryCsv(input.telemetry.entries),
    );
    files['telemetry/sessions.csv'] = encoder.encode(
      toTelemetrySessionsCsv(input.telemetry.sessions),
    );
    files['telemetry/README.md'] = encoder.encode(
      [
        '# Naturalistic telemetry — Phase 13',
        '',
        'The CSVs in this directory are **plausibility-check data**, not',
        'a replacement for the controlled benchmark numbers in `bundle.json`',
        'or `measurements.csv`. See `METHODOLOGY.md` §Naturalistic for the',
        'full rationale.',
        '',
        '- `usage_naturalistic.csv` — one row per instrumented file-manager action.',
        '- `sessions.csv` — telemetry session metadata (environment id, start/end timestamps).',
        '',
      ].join('\n'),
    );
  }

  const manifest = Object.keys(files)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((name) => `${sha256Hex(files[name]!)}  ${name}`)
    .join('\n');
  files['manifest.txt'] = encoder.encode(`${manifest}\n`);

  const entries: ZipEntry[] = Object.keys(files)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((name) => ({ name, bytes: files[name]! }));

  return {
    bytes: encodeZip(entries),
    fileName: bundleFileName(run),
  };
}

function sha256Hex(bytes: Uint8Array): string {
  const digest = hasher.sha256(bytes);
  let s = '';
  for (let i = 0; i < digest.length; i++) {
    s += digest[i]!.toString(16).padStart(2, '0');
  }
  return s;
}

function bundleFileName(run: SavedRun): string {
  const sha = run.run.appVersion?.gitSha ?? 'unknown';
  const date = new Date(run.run.createdAt)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
  const shortRunId = run.run.id.slice(0, 8);
  return `wasmvault-${sha}-${date}-${shortRunId}.zip`;
}
