import { lazy, Suspense, useEffect, useState } from 'react';

import { CampaignPanel } from '../components/benchmark/CampaignPanel';
import { ExportPanel } from '../components/benchmark/ExportPanel';
import { MatrixConfigPanel } from '../components/benchmark/MatrixConfigPanel';
import { RunHistoryPanel } from '../components/benchmark/RunHistoryPanel';
import { RunProgressPanel } from '../components/benchmark/RunProgressPanel';
import { TelemetryPanel } from '../components/benchmark/TelemetryPanel';
import { RouteHint } from '../components/RouteHint';
import { TopBar } from '../components/TopBar';
import { useBenchmark } from '../context/BenchmarkContext';

// `ResultsPanel` pulls in Recharts (~160 kB gzipped). It only renders
// once the user has a completed run, so we lazy-load the whole panel
// to keep the initial bundle lean.
const ResultsPanel = lazy(() =>
  import('../components/benchmark/ResultsPanel').then((m) => ({ default: m.ResultsPanel })),
);

type Tab = 'controlled' | 'telemetry';

export function BenchmarkView() {
  const {
    state,
    results,
    resetRun,
    activeCampaign,
    campaignLiveProgress,
    currentConfigId,
    completedIds,
    totalConfigs,
  } = useBenchmark();
  const [tab, setTab] = useState<Tab>('controlled');

  const running = state === 'running' || activeCampaign !== null;

  useEffect(() => {
    if (!running) return;
    const previousTitle = document.title;
    document.title = formatRunningTitle({
      campaignLabel: activeCampaign?.label ?? null,
      presetIndex: campaignLiveProgress?.presetIndex ?? null,
      presetTotal: campaignLiveProgress?.presetTotal ?? null,
      configIndex: campaignLiveProgress?.configIndex ?? null,
      configTotal: campaignLiveProgress?.configTotal ?? null,
      singleConfigId: currentConfigId,
      singleCompleted: completedIds.length,
      singleTotal: totalConfigs,
    });
    return () => {
      document.title = previousTitle;
    };
  }, [
    running,
    activeCampaign,
    campaignLiveProgress,
    currentConfigId,
    completedIds.length,
    totalConfigs,
  ]);

  useEffect(() => {
    if (!running) return;
    const handler = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [running]);

  return (
    <div className="benchmark-view">
      <TopBar title="WasmVault · Benchmark" />
      {import.meta.env.DEV && (
        <div className="dev-build-warning" role="status">
          <strong>Dev build — not suitable for thesis-grade measurements.</strong> The dev
          server serves unbundled, source-mapped code with HMR enabled. Run{' '}
          <code>npm run build &amp;&amp; npm run preview</code> for measurement-quality runs.
        </div>
      )}
      <div className="benchmark-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'controlled'}
          className={tab === 'controlled' ? 'benchmark-tab--active' : ''}
          onClick={() => setTab('controlled')}
        >
          Controlled benchmarks
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'telemetry'}
          className={tab === 'telemetry' ? 'benchmark-tab--active' : ''}
          onClick={() => setTab('telemetry')}
        >
          Naturalistic observations
        </button>
      </div>
      <div className="benchmark-layout">
        <aside className="benchmark-sidebar">{tab === 'controlled' && <RunHistoryPanel />}</aside>
        <main id="main-content" tabIndex={-1} className="benchmark-main">
          {tab === 'controlled' && (
            <RouteHint id="benchmark-controlled">
              <strong>Controlled benchmarks.</strong> Pick a preset (Quick / Medium / Full), tick
              which categories and engines to run, then press <em>Start benchmark</em>. The
              pre-flight checklist enforces measurement hygiene; after the run, eight export buttons
              appear for CSV, JSON, LaTeX, and Markdown appendices. Press <kbd>?</kbd> at any time
              for keyboard shortcuts.
            </RouteHint>
          )}
          {tab === 'telemetry' && (
            <RouteHint id="benchmark-telemetry">
              <strong>Naturalistic observations.</strong> Single-shot timings from real file-manager
              usage — enable <em>Observation mode</em> in the Files view first. This modality is a
              plausibility check, not a replacement for the controlled benchmarks.
            </RouteHint>
          )}
          {tab === 'controlled' ? (
            <>
              <MatrixConfigPanel />
              <CampaignPanel />
              <RunProgressPanel />
              {state === 'done' && results && (
                <>
                  <Suspense
                    fallback={
                      <p role="status" className="state-loading">
                        Loading charts…
                      </p>
                    }
                  >
                    <ResultsPanel results={results} />
                  </Suspense>
                  <ExportPanel />
                  <button type="button" className="btn btn--secondary" onClick={resetRun}>
                    Reset
                  </button>
                </>
              )}
            </>
          ) : (
            <TelemetryPanel />
          )}
        </main>
      </div>
    </div>
  );
}

interface RunningTitleInput {
  readonly campaignLabel: string | null;
  readonly presetIndex: number | null;
  readonly presetTotal: number | null;
  readonly configIndex: number | null;
  readonly configTotal: number | null;
  readonly singleConfigId: string | null;
  readonly singleCompleted: number;
  readonly singleTotal: number;
}

function formatRunningTitle(input: RunningTitleInput): string {
  if (input.campaignLabel !== null) {
    const presetPart =
      input.presetIndex !== null && input.presetTotal !== null
        ? `Preset ${input.presetIndex + 1}/${input.presetTotal}`
        : 'Running';
    const configPart =
      input.configTotal !== null && input.configTotal > 0 && input.configIndex !== null
        ? ` · Config ${Math.min(input.configIndex + 1, input.configTotal)}/${input.configTotal}`
        : '';
    return `${presetPart}${configPart} · ${input.campaignLabel} — WasmVault`;
  }
  if (input.singleTotal > 0) {
    const idx = Math.min(input.singleCompleted + 1, input.singleTotal);
    return `Config ${idx}/${input.singleTotal} — WasmVault`;
  }
  return 'Running — WasmVault';
}
