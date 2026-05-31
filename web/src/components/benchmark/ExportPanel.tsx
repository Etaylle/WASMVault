import { useBenchmark } from '../../context/BenchmarkContext';
import { useTelemetry } from '../../context/TelemetryContext';
import { buildDataAppendix } from '../../persistence/dataAppendix';
import { toJsonBundle, toMeasurementsCsv, toSummaryCsv } from '../../persistence/ExportService';
import {
  toConfigSummaryLatex,
  toGroupComparisonLatex,
  toMemoryComparisonLatex,
} from '../../persistence/latexExport';
import { buildReproBundle } from '../../persistence/reproBundle';

function triggerDownload(name: string, mimeType: string, body: string | Uint8Array): void {
  // `.slice()` normalises to an ArrayBuffer-backed view — the Blob
  // constructor rejects `Uint8Array<ArrayBufferLike>` under strict TS
  // because it could in principle wrap a SharedArrayBuffer.
  const part = typeof body === 'string' ? body : body.slice();
  const blob = new Blob([part], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function ExportPanel() {
  const { currentSavedRun } = useBenchmark();
  const { entries: telemetryEntries, sessions: telemetrySessions } = useTelemetry();
  if (!currentSavedRun) return null;
  const shortId = currentSavedRun.run.id.slice(0, 8);
  return (
    <section className="export-panel">
      <h3>Export</h3>
      <p>Download the current run for offline analysis or thesis appendices.</p>
      <div className="export-buttons">
        <button
          type="button"
          className="btn btn--primary"
          onClick={() =>
            triggerDownload(
              `wasmvault-${shortId}.json`,
              'application/json',
              toJsonBundle(currentSavedRun),
            )
          }
        >
          JSON bundle
        </button>
        <button
          type="button"
          className="btn btn--primary"
          onClick={() =>
            triggerDownload(
              `wasmvault-${shortId}-measurements.csv`,
              'text/csv',
              toMeasurementsCsv(currentSavedRun),
            )
          }
        >
          Measurements CSV
        </button>
        <button
          type="button"
          className="btn btn--primary"
          onClick={() =>
            triggerDownload(
              `wasmvault-${shortId}-summary.csv`,
              'text/csv',
              toSummaryCsv(currentSavedRun),
            )
          }
        >
          Summary CSV
        </button>
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => {
            const bundle = buildReproBundle({
              run: currentSavedRun,
              ...(telemetryEntries.length > 0
                ? { telemetry: { entries: telemetryEntries, sessions: telemetrySessions } }
                : {}),
            });
            triggerDownload(bundle.fileName, 'application/zip', bundle.bytes);
          }}
        >
          Reproducibility bundle (zip)
        </button>
        <button
          type="button"
          className="btn btn--primary"
          onClick={() =>
            triggerDownload(
              `wasmvault-${shortId}-configs.tex`,
              'text/x-latex',
              toConfigSummaryLatex(currentSavedRun),
            )
          }
        >
          LaTeX (configs)
        </button>
        <button
          type="button"
          className="btn btn--primary"
          onClick={() =>
            triggerDownload(
              `wasmvault-${shortId}-groups.tex`,
              'text/x-latex',
              toGroupComparisonLatex(currentSavedRun.run.groupComparisons ?? []),
            )
          }
        >
          LaTeX (groups)
        </button>
        <button
          type="button"
          className="btn btn--primary"
          onClick={() =>
            triggerDownload(
              `wasmvault-${shortId}-memory.tex`,
              'text/x-latex',
              toMemoryComparisonLatex(currentSavedRun.run.groupComparisons ?? []),
            )
          }
        >
          LaTeX (memory)
        </button>
        <button
          type="button"
          className="btn btn--primary"
          onClick={() =>
            triggerDownload(
              `wasmvault-${shortId}-appendix.md`,
              'text/markdown',
              buildDataAppendix([currentSavedRun]),
            )
          }
        >
          Data appendix (Markdown)
        </button>
      </div>
    </section>
  );
}
