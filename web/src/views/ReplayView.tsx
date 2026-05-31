import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { TopBar } from '../components/TopBar';
import type { RunnerFactory } from '../experiment/BenchmarkRunner';
import {
  ExperimentController,
  type ControllerProgressEvent,
  type ExperimentResults,
} from '../experiment/ExperimentController';
import { RealWorkerRunner } from '../experiment/RealWorkerRunner';
import {
  benjaminiHochberg,
  cliffsDelta,
  cliffsDeltaMagnitude,
  mannWhitneyU,
  type CliffsDeltaMagnitude,
} from '../experiment/Statistics';
import { generateMatrix } from '../experiment/TestMatrix';
import { resolveAppVersion } from '../persistence/appVersion';
import { assembleSavedRun } from '../persistence/assembleSavedRun';
import { captureFingerprint, withContention } from '../persistence/EnvironmentFingerprint';
import type { RunRepository } from '../persistence/RunRepository';
import type { SavedRun, StoredMeasurement } from '../persistence/schemas';

export interface ReplayViewProps {
  readonly runId: string;
  readonly runRepository: RunRepository;
  readonly makeRunner?: RunnerFactory;
  readonly generateRunId?: () => string;
}

type ReplayState = 'loading' | 'ready' | 'running' | 'done' | 'error';

export function ReplayView({
  runId,
  runRepository,
  makeRunner = () => new RealWorkerRunner(),
  generateRunId = defaultRunId,
}: ReplayViewProps) {
  const [original, setOriginal] = useState<SavedRun | null>(null);
  const [state, setState] = useState<ReplayState>('loading');
  const [replayResults, setReplayResults] = useState<ExperimentResults | null>(null);
  const [replayRunId, setReplayRunId] = useState<string | null>(null);
  const [progressText, setProgressText] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let cancelled = false;
    runRepository
      .getRun(runId)
      .then((run) => {
        if (cancelled) return;
        if (!run) {
          setError(`Run '${runId}' not found`);
          setState('error');
        } else {
          setOriginal(run);
          setState('ready');
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
        setState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [runId, runRepository]);

  const startReplay = useCallback(async () => {
    if (!original || state === 'running') return;
    setState('running');
    setError(null);
    setProgressText('Initialising…');

    const abort = new AbortController();
    abortRef.current = abort;
    try {
      const configs = generateMatrix(original.run.matrixParamsSnapshot);
      const controller = new ExperimentController(makeRunner);
      const res = await controller.run(configs, {
        cancelSignal: abort.signal,
        onProgress: (ev: ControllerProgressEvent) => {
          if (ev.kind === 'config-start') {
            setProgressText(`Running ${ev.index + 1} / ${ev.total}: ${ev.configId}`);
          }
        },
      });
      if (abort.signal.aborted) {
        setState('ready');
        setProgressText('');
        return;
      }
      setReplayResults(res);

      const env = withContention(await captureFingerprint(), res.initialContention);
      const appVersion = await resolveAppVersion();
      const newRunId = generateRunId();
      const saved = assembleSavedRun({
        experiment: res,
        environment: env,
        runId: newRunId,
        createdAt: Date.now(),
        masterSeed: original.run.masterSeed,
        matrixParamsSnapshot: original.run.matrixParamsSnapshot,
        appVersion,
        replayOf: original.run.id,
      });
      await runRepository.saveRun(saved);
      setReplayRunId(newRunId);
      setState('done');
      setProgressText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setState('error');
    } finally {
      abortRef.current = null;
    }
  }, [original, state, makeRunner, generateRunId, runRepository]);

  const comparisons = useMemo(() => {
    if (!original || !replayResults) return [];
    return buildComparisons(original, replayResults);
  }, [original, replayResults]);

  return (
    <div className="replay-view">
      <TopBar title="WasmVault · Replay" />
      <main id="main-content" tabIndex={-1}>
        {state === 'loading' && (
          <p role="status" className="state-loading">
            Loading run {runId}…
          </p>
        )}
        {state === 'error' && (
          <div className="alert alert--danger" role="alert">
            <strong>Replay error</strong>
            <p>{error}</p>
          </div>
        )}
        {original && state !== 'loading' && (
          <section className="replay-summary">
            <h2>Replay of {original.run.id}</h2>
            <dl>
              <dt>Master seed</dt>
              <dd>{original.run.masterSeed}</dd>
              <dt>Configs</dt>
              <dd>{original.configs.length}</dd>
              <dt>Captured</dt>
              <dd>{new Date(original.run.createdAt).toLocaleString()}</dd>
              <dt>Git SHA at capture</dt>
              <dd>{original.run.appVersion?.gitSha ?? 'unknown'}</dd>
            </dl>
            {(state === 'ready' || state === 'error') && (
              <button
                type="button"
                className="btn btn--primary btn--lg"
                onClick={() => void startReplay()}
              >
                Start replay
              </button>
            )}
            {state === 'running' && (
              <>
                <p role="status">Replaying: {progressText}</p>
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={() => abortRef.current?.abort()}
                >
                  Stop
                </button>
              </>
            )}
          </section>
        )}
        {state === 'done' && replayRunId && (
          <section className="replay-verdict" aria-labelledby="replay-verdict-heading">
            <h3 id="replay-verdict-heading">Replay saved as {replayRunId}</h3>
            <p>
              Replay complete. Below: Mann-Whitney U (two-tailed) for each configuration's compute
              timings, plus Cliff's δ for effect size and a Benjamini-Hochberg-adjusted p-value
              across all comparisons. An adjusted p ≥ 0.05 means the null "same distribution" cannot
              be rejected after correcting for multiple comparisons —{' '}
              <em>consistent with reproducible behaviour.</em>
            </p>
          </section>
        )}
        {comparisons.length > 0 && (
          <div className="table-scroll">
            <table className="replay-table">
              <caption>Original vs. replay compute times</caption>
              <thead>
                <tr>
                  <th scope="col">Config</th>
                  <th scope="col">Original median (ms)</th>
                  <th scope="col">Replay median (ms)</th>
                  <th scope="col">δ</th>
                  <th scope="col">Magnitude</th>
                  <th scope="col">U</th>
                  <th scope="col">p raw</th>
                  <th scope="col">p adj</th>
                  <th scope="col">Verdict</th>
                </tr>
              </thead>
              <tbody>
                {comparisons.map((c) => {
                  const diverged = c.pValueAdjusted < 0.05;
                  return (
                    <tr
                      key={c.configId}
                      className={diverged ? 'replay-row-diverge' : 'replay-row-ok'}
                    >
                      <td>{c.configId}</td>
                      <td>{c.originalMedianMs.toFixed(3)}</td>
                      <td>{c.replayMedianMs.toFixed(3)}</td>
                      <td>{c.cliffsDelta.toFixed(3)}</td>
                      <td>{c.cliffsDeltaMagnitude}</td>
                      <td>{c.result.u}</td>
                      <td>{c.result.pValue.toFixed(4)}</td>
                      <td>{c.pValueAdjusted.toFixed(4)}</td>
                      <td>{diverged ? 'diverged' : 'match'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}

interface Comparison {
  readonly configId: string;
  readonly originalMedianMs: number;
  readonly replayMedianMs: number;
  readonly result: ReturnType<typeof mannWhitneyU>;
  readonly pValueAdjusted: number;
  readonly cliffsDelta: number;
  readonly cliffsDeltaMagnitude: CliffsDeltaMagnitude;
}

function buildComparisons(original: SavedRun, replay: ExperimentResults): Comparison[] {
  const originalByConfig = new Map<string, number[]>();
  for (const m of original.measurements) {
    const list = originalByConfig.get(m.configId) ?? [];
    list.push(m.computeMs);
    originalByConfig.set(m.configId, list);
  }

  const rows: Omit<Comparison, 'pValueAdjusted'>[] = [];
  for (const [configId, replayResult] of replay.configs) {
    const originalSamples = originalByConfig.get(configId) ?? [];
    if (originalSamples.length === 0) continue;
    const replaySamples = replayResult.measurements.map((m) => m.timings.computeMs);
    const delta = cliffsDelta(originalSamples, replaySamples);
    rows.push({
      configId,
      originalMedianMs: median(originalSamples),
      replayMedianMs: median(replaySamples),
      result: mannWhitneyU(originalSamples, replaySamples),
      cliffsDelta: delta,
      cliffsDeltaMagnitude: cliffsDeltaMagnitude(delta),
    });
  }
  const adjusted = benjaminiHochberg(rows.map((r) => r.result.pValue));
  return rows.map((r, i) => ({ ...r, pValueAdjusted: adjusted[i]! }));
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  return n % 2 === 0 ? (sorted[n / 2 - 1]! + sorted[n / 2]!) / 2 : sorted[(n - 1) / 2]!;
}

function defaultRunId(): string {
  const g = globalThis as unknown as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 11)}`;
}

// Keep the unused-import linter quiet in cases where the type is not
// referenced directly in the JSX above. (`StoredMeasurement` is only
// used via structural typing in `buildComparisons`.)
export type { StoredMeasurement };
