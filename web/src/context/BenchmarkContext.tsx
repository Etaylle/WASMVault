import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import type { ProgressEvent, RunnerFactory } from '../experiment/BenchmarkRunner';
import {
  CampaignOrchestrator,
  type CampaignDefinition,
  type CampaignEvent,
  type CampaignRepository,
  type StoredCampaign,
} from '../experiment/campaigns';
import {
  ExperimentController,
  type ControllerProgressEvent,
  type ExperimentResults,
  type ConfigResult,
} from '../experiment/ExperimentController';
import type { ProgressPhase } from '../experiment/BenchmarkRunner';
import {
  PRESETS,
  presetMatrix,
  type PresetBlueprint,
  type PresetName,
} from '../experiment/matrixPresets';
import { RealWorkerRunner } from '../experiment/RealWorkerRunner';
import type { MeasurementRecord } from '../experiment/BenchmarkRunner';
import {
  generateMatrix,
  type Category,
  type EngineKind,
  type TestConfig,
} from '../experiment/TestMatrix';
import type { PreFlightReport } from '../experiment/preFlight';
import { resolveAppVersion, type AppVersion } from '../persistence/appVersion';
import { assembleSavedRun } from '../persistence/assembleSavedRun';
import { captureFingerprint, withContention } from '../persistence/EnvironmentFingerprint';
import type { RunRepository } from '../persistence/RunRepository';
import type { RunMetadata, SavedRun, StoredEnvironment } from '../persistence/schemas';

export type BenchmarkState = 'idle' | 'running' | 'done' | 'error';

/**
 * Within-campaign progress derived from the orchestrator's event
 * stream. `null` when no campaign is running. Updated on every
 * preset / config / phase event so the dashboard can render a
 * live overview (preset bar, config bar, current phase, ETA).
 */
export interface CampaignLiveProgress {
  readonly presetName: PresetName | null;
  /** 0-based index of the currently-running preset. */
  readonly presetIndex: number;
  readonly presetTotal: number;
  readonly currentConfigId: string | null;
  /** 0-based index of the currently-running config within the preset. */
  readonly configIndex: number;
  readonly configTotal: number;
  readonly phase: ProgressPhase | null;
  readonly phaseCurrent: number;
  readonly phaseTotal: number;
  readonly completedConfigsInPreset: number;
  /** Remaining cool-down milliseconds, or `null` outside of a cool-down. */
  readonly cooldownRemainingMs: number | null;
}

/**
 * All state + commands the benchmark dashboard needs. Consumed via
 * `useBenchmark()`. Split into three logical blocks:
 *   1. configuration (preset / categories / engines / seed),
 *   2. live run state (progress, current config id, completed ids, totals),
 *   3. history + persistence (current saved run, past runs list, load/reset).
 */
export interface BenchmarkContextValue {
  readonly presets: Readonly<Record<PresetName, PresetBlueprint>>;
  readonly preset: PresetName;
  readonly setPreset: (name: PresetName) => void;
  readonly categories: readonly Category[];
  readonly toggleCategory: (c: Category) => void;
  readonly engines: readonly EngineKind[];
  readonly toggleEngine: (e: EngineKind) => void;
  readonly masterSeed: number;
  readonly setMasterSeed: (n: number) => void;

  readonly upcomingConfigs: readonly TestConfig[];

  readonly state: BenchmarkState;
  readonly progress: ReadonlyMap<string, ProgressEvent>;
  readonly completedIds: readonly string[];
  readonly currentConfigId: string | null;
  readonly totalConfigs: number;
  readonly results: ExperimentResults | null;
  readonly error: string | null;

  readonly currentSavedRun: SavedRun | null;
  readonly currentRunId: string | null;
  readonly history: readonly RunMetadata[];

  readonly startRun: (preFlight?: PreFlightReport) => Promise<void>;
  readonly cancelRun: () => void;
  readonly resetRun: () => void;
  readonly loadRun: (runId: string) => Promise<void>;
  readonly refreshHistory: () => Promise<void>;

  // Phase 14.4 — campaign orchestration.
  readonly campaigns: readonly StoredCampaign[];
  readonly activeCampaign: StoredCampaign | null;
  readonly campaignEvent: CampaignEvent | null;
  readonly campaignLiveProgress: CampaignLiveProgress | null;
  readonly campaignStartedAt: number | null;
  readonly startCampaign: (definition: CampaignDefinition, label: string) => Promise<void>;
  readonly resumeCampaign: (id: string) => Promise<void>;
  readonly abortCampaign: () => void;
  readonly deleteCampaign: (id: string) => Promise<void>;
}

const BenchmarkContext = createContext<BenchmarkContextValue | null>(null);

interface BenchmarkProviderProps {
  readonly children: ReactNode;
  readonly makeRunner?: RunnerFactory;
  readonly initialSeed?: number;
  readonly initialPreset?: PresetName;
  /** Repository for auto-save + history. Optional — `null` disables history. */
  readonly runRepository?: RunRepository | null;
  /** Injection hook for tests — returns a pre-made fingerprint. */
  readonly captureEnvironment?: () => Promise<StoredEnvironment>;
  /** Injection hook for tests — returns a stable run id. */
  readonly generateRunId?: () => string;
  /** Injection hook for tests — returns a pre-made app-version stamp. */
  readonly captureAppVersion?: () => Promise<AppVersion>;
  /** Campaign persistence — defaults to `runRepository.campaignRepository()`. */
  readonly campaignRepository?: CampaignRepository | null;
  /** Test-only — override the SHA-256 used by the campaign checkpoint hash. */
  readonly sha256Hex?: (input: string) => Promise<string>;
  /** Test-only — compresses the per-preset cool-down in unit tests. */
  readonly sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

const ALL_CATEGORIES: readonly Category[] = ['image', 'sort', 'hash', 'numerical'];
const ALL_ENGINES: readonly EngineKind[] = ['js', 'wasm'];

/**
 * Top-level provider for the `/benchmark` route. Owns the test matrix config,
 * drives the `ExperimentController`, and (when a repository is supplied) auto-
 * saves completed runs to IndexedDB. All four injection props
 * (`makeRunner`, `runRepository`, `captureEnvironment`, `generateRunId`) have
 * production defaults and are overridden only by tests.
 */
export function BenchmarkProvider({
  children,
  makeRunner = () => new RealWorkerRunner(),
  initialSeed = 42,
  initialPreset = 'quick',
  runRepository = null,
  captureEnvironment = captureFingerprint,
  generateRunId = defaultRunId,
  captureAppVersion = () => resolveAppVersion(),
  campaignRepository = null,
  sha256Hex,
  sleep,
}: BenchmarkProviderProps) {
  const [preset, setPreset] = useState<PresetName>(initialPreset);
  const [categories, setCategories] = useState<readonly Category[]>(ALL_CATEGORIES);
  const [engines, setEngines] = useState<readonly EngineKind[]>(ALL_ENGINES);
  const [masterSeed, setMasterSeed] = useState<number>(initialSeed);

  const [state, setState] = useState<BenchmarkState>('idle');
  const [progress, setProgress] = useState<Map<string, ProgressEvent>>(new Map());
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [currentConfigId, setCurrentConfigId] = useState<string | null>(null);
  const [totalConfigs, setTotalConfigs] = useState(0);
  const [results, setResults] = useState<ExperimentResults | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [currentSavedRun, setCurrentSavedRun] = useState<SavedRun | null>(null);
  const [currentRunId, setCurrentRunId] = useState<string | null>(null);
  const [history, setHistory] = useState<readonly RunMetadata[]>([]);

  const [campaigns, setCampaigns] = useState<readonly StoredCampaign[]>([]);
  const [activeCampaign, setActiveCampaign] = useState<StoredCampaign | null>(null);
  const [campaignEvent, setCampaignEvent] = useState<CampaignEvent | null>(null);
  const [campaignLiveProgress, setCampaignLiveProgress] = useState<CampaignLiveProgress | null>(
    null,
  );
  const [campaignStartedAt, setCampaignStartedAt] = useState<number | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const environmentRef = useRef<StoredEnvironment | null>(null);
  const campaignOrchestratorRef = useRef<CampaignOrchestrator | null>(null);

  const upcomingConfigs = useMemo(() => {
    if (categories.length === 0 || engines.length === 0) return [];
    const params = presetMatrix(preset, { categories, engines }, masterSeed);
    return generateMatrix(params);
  }, [preset, categories, engines, masterSeed]);

  const toggleCategory = useCallback(
    (c: Category) =>
      setCategories((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c])),
    [],
  );
  const toggleEngine = useCallback(
    (e: EngineKind) =>
      setEngines((prev) => (prev.includes(e) ? prev.filter((x) => x !== e) : [...prev, e])),
    [],
  );

  const refreshHistory = useCallback(async () => {
    if (!runRepository) return;
    const items = await runRepository.listRuns();
    setHistory(items);
  }, [runRepository]);

  const startRun = useCallback(
    async (preFlight?: PreFlightReport) => {
      if (state === 'running' || upcomingConfigs.length === 0) return;
      setState('running');
      setProgress(new Map());
      setCompletedIds([]);
      setCurrentConfigId(null);
      setTotalConfigs(upcomingConfigs.length);
      setResults(null);
      setError(null);

      const abort = new AbortController();
      abortRef.current = abort;

      const controller = new ExperimentController(makeRunner);
      try {
        const res = await controller.run(upcomingConfigs, {
          cancelSignal: abort.signal,
          onProgress: (ev: ControllerProgressEvent) => {
            if (abort.signal.aborted) return;
            if (ev.kind === 'config-start') {
              setCurrentConfigId(ev.configId);
            } else if (ev.kind === 'phase') {
              setProgress((prev) => {
                const next = new Map(prev);
                next.set(ev.configId, ev);
                return next;
              });
            } else if (ev.kind === 'config-done') {
              setCompletedIds((prev) => [...prev, ev.configId]);
              setCurrentConfigId(null);
            }
          },
        });
        if (abort.signal.aborted) {
          setState('idle');
        } else {
          setResults(res);
          setState('done');
          if (runRepository) {
            try {
              if (!environmentRef.current) {
                environmentRef.current = await captureEnvironment();
              }
              const [envWithProbe, appVersion] = [
                withContention(environmentRef.current, res.initialContention),
                await captureAppVersion(),
              ];
              const runId = generateRunId();
              const saved = assembleSavedRun({
                experiment: res,
                environment: envWithProbe,
                runId,
                createdAt: Date.now(),
                masterSeed,
                matrixParamsSnapshot: presetMatrix(preset, { categories, engines }, masterSeed),
                appVersion,
                preFlight: preFlight ?? null,
              });
              await runRepository.saveRun(saved);
              setCurrentSavedRun(saved);
              setCurrentRunId(runId);
              const refreshed = await runRepository.listRuns();
              setHistory(refreshed);
            } catch (saveErr) {
              // Save failures are non-fatal — results stay on screen, user can still export manually.
              console.error('Benchmark run save failed:', saveErr);
            }
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        setState('error');
      } finally {
        abortRef.current = null;
      }
    },
    [
      state,
      upcomingConfigs,
      makeRunner,
      runRepository,
      captureEnvironment,
      generateRunId,
      captureAppVersion,
      masterSeed,
      preset,
      categories,
      engines,
    ],
  );

  const cancelRun = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  // -----------------------------------------------------------------
  // Phase 14.4 — campaign orchestration helpers + actions
  // -----------------------------------------------------------------

  const refreshCampaigns = useCallback(async () => {
    if (!campaignRepository) return;
    const list = await campaignRepository.list();
    setCampaigns(list);
  }, [campaignRepository]);

  const runPresetAndSave = useCallback(
    async (
      presetName: PresetName,
      definition: CampaignDefinition,
      campaignId: string,
      signal: AbortSignal,
      onControllerEvent: (event: ControllerProgressEvent) => void,
    ): Promise<string> => {
      if (!runRepository) throw new Error('campaign requires a run repository');
      const params = presetMatrix(
        presetName,
        { categories: definition.categories, engines: definition.engines },
        definition.masterSeed,
      );
      const configs = generateMatrix(params);
      const controller = new ExperimentController(makeRunner);
      const runOptions = definition.adaptiveStopping
        ? {
            cancelSignal: signal,
            onProgress: onControllerEvent,
            adaptiveStopping: {
              relCiWidthThreshold: definition.adaptiveStopping.relCiWidthThreshold,
              maxIterations: definition.adaptiveStopping.maxIterations,
              bootstrapSeed: definition.masterSeed,
            },
          }
        : { cancelSignal: signal, onProgress: onControllerEvent };
      const res = await controller.run(configs, runOptions);
      if (signal.aborted) throw new Error('campaign-aborted');
      if (!environmentRef.current) {
        environmentRef.current = await captureEnvironment();
      }
      const env = withContention(environmentRef.current, res.initialContention);
      const appVersion = await captureAppVersion();
      const runId = generateRunId();
      const saved = assembleSavedRun({
        experiment: res,
        environment: env,
        runId,
        createdAt: Date.now(),
        masterSeed: definition.masterSeed,
        matrixParamsSnapshot: params,
        appVersion,
        preFlight: definition.preFlight,
        campaignId,
      });
      await runRepository.saveRun(saved);
      return runId;
    },
    [makeRunner, runRepository, captureEnvironment, captureAppVersion, generateRunId],
  );

  const runCampaign = useCallback(
    async (campaignId: string) => {
      if (!campaignRepository) throw new Error('campaign repository not configured');
      const current = await campaignRepository.get(campaignId);
      if (!current) throw new Error(`campaign ${campaignId} not found`);
      const presetNames = current.definition.presets;
      const orchestrator = new CampaignOrchestrator(
        {
          repository: campaignRepository,
          runAndSave: runPresetAndSave,
          sleep:
            sleep ??
            ((ms, signal) =>
              new Promise<void>((resolve) => {
                const timer = setTimeout(() => resolve(), ms);
                signal.addEventListener('abort', () => {
                  clearTimeout(timer);
                  resolve();
                });
              })),
          clock: { now: () => Date.now() },
          sha256Hex: sha256Hex ?? defaultSha256Hex,
        },
        (event) => {
          setCampaignEvent(event);
          setCampaignLiveProgress((prev) => applyEventToProgress(prev, event, presetNames));
        },
      );
      campaignOrchestratorRef.current = orchestrator;
      setActiveCampaign(current);
      setCampaignStartedAt(Date.now());
      setCampaignLiveProgress({
        presetName: presetNames[current.progress.nextPresetIndex] ?? null,
        presetIndex: current.progress.nextPresetIndex,
        presetTotal: presetNames.length,
        currentConfigId: null,
        configIndex: 0,
        configTotal: 0,
        phase: null,
        phaseCurrent: 0,
        phaseTotal: 0,
        completedConfigsInPreset: 0,
        cooldownRemainingMs: null,
      });
      try {
        await orchestrator.run(campaignId);
      } finally {
        campaignOrchestratorRef.current = null;
        const refreshed = await campaignRepository.get(campaignId);
        setActiveCampaign(null);
        setCampaignLiveProgress(null);
        setCampaignStartedAt(null);
        if (refreshed) {
          setCampaigns((prev) => {
            const filtered = prev.filter((c) => c.id !== refreshed.id);
            return [refreshed, ...filtered];
          });
        }
        await refreshHistory();
      }
    },
    [campaignRepository, runPresetAndSave, sleep, sha256Hex, refreshHistory],
  );

  const startCampaign = useCallback(
    async (definition: CampaignDefinition, label: string) => {
      if (!campaignRepository) throw new Error('campaign repository not configured');
      const id = generateRunId();
      const now = Date.now();
      const initialProgress = {
        nextPresetIndex: 0,
        completedRunIds: [],
        updatedAt: now,
        stateSha: await (sha256Hex ?? defaultSha256Hex)(
          JSON.stringify({ nextPresetIndex: 0, completedRunIds: [], updatedAt: now }),
        ),
      };
      const campaign: StoredCampaign = {
        id,
        createdAt: now,
        label,
        definition,
        progress: initialProgress,
        status: 'running',
        completedAt: null,
      };
      await campaignRepository.create(campaign);
      await refreshCampaigns();
      await runCampaign(id);
    },
    [campaignRepository, generateRunId, sha256Hex, refreshCampaigns, runCampaign],
  );

  const resumeCampaign = useCallback(
    async (id: string) => {
      if (!campaignRepository) return;
      await runCampaign(id);
    },
    [campaignRepository, runCampaign],
  );

  const abortCampaign = useCallback(() => {
    campaignOrchestratorRef.current?.abortCampaign('user-aborted');
  }, []);

  const deleteCampaign = useCallback(
    async (id: string) => {
      if (!campaignRepository) return;
      await campaignRepository.delete(id);
      await refreshCampaigns();
    },
    [campaignRepository, refreshCampaigns],
  );

  const resetRun = useCallback(() => {
    if (state === 'running') return;
    setState('idle');
    setProgress(new Map());
    setCompletedIds([]);
    setCurrentConfigId(null);
    setTotalConfigs(0);
    setResults(null);
    setError(null);
    setCurrentSavedRun(null);
    setCurrentRunId(null);
  }, [state]);

  const loadRun = useCallback(
    async (runId: string) => {
      if (!runRepository) return;
      const saved = await runRepository.getRun(runId);
      if (!saved) return;
      setCurrentSavedRun(saved);
      setCurrentRunId(runId);
      setResults(savedRunToExperimentResults(saved));
      setState('done');
    },
    [runRepository],
  );

  // Seed history on mount.
  useEffect(() => {
    if (runRepository) {
      void refreshHistory();
    }
  }, [runRepository, refreshHistory]);

  useEffect(() => {
    if (campaignRepository) {
      void refreshCampaigns();
    }
  }, [campaignRepository, refreshCampaigns]);

  const value = useMemo<BenchmarkContextValue>(
    () => ({
      presets: PRESETS,
      preset,
      setPreset,
      categories,
      toggleCategory,
      engines,
      toggleEngine,
      masterSeed,
      setMasterSeed,
      upcomingConfigs,
      state,
      progress,
      completedIds,
      currentConfigId,
      totalConfigs,
      results,
      error,
      currentSavedRun,
      currentRunId,
      history,
      startRun,
      cancelRun,
      resetRun,
      loadRun,
      refreshHistory,
      campaigns,
      activeCampaign,
      campaignEvent,
      campaignLiveProgress,
      campaignStartedAt,
      startCampaign,
      resumeCampaign,
      abortCampaign,
      deleteCampaign,
    }),
    [
      preset,
      categories,
      toggleCategory,
      engines,
      toggleEngine,
      masterSeed,
      upcomingConfigs,
      state,
      progress,
      completedIds,
      currentConfigId,
      totalConfigs,
      results,
      error,
      currentSavedRun,
      currentRunId,
      history,
      startRun,
      cancelRun,
      resetRun,
      loadRun,
      refreshHistory,
      campaigns,
      activeCampaign,
      campaignEvent,
      campaignLiveProgress,
      campaignStartedAt,
      startCampaign,
      resumeCampaign,
      abortCampaign,
      deleteCampaign,
    ],
  );

  return <BenchmarkContext.Provider value={value}>{children}</BenchmarkContext.Provider>;
}

function applyEventToProgress(
  prev: CampaignLiveProgress | null,
  event: CampaignEvent,
  presetNames: readonly PresetName[],
): CampaignLiveProgress | null {
  const base: CampaignLiveProgress = prev ?? {
    presetName: presetNames[0] ?? null,
    presetIndex: 0,
    presetTotal: presetNames.length,
    currentConfigId: null,
    configIndex: 0,
    configTotal: 0,
    phase: null,
    phaseCurrent: 0,
    phaseTotal: 0,
    completedConfigsInPreset: 0,
    cooldownRemainingMs: null,
  };
  switch (event.kind) {
    case 'preset-start':
      return {
        ...base,
        presetIndex: event.presetIndex,
        presetTotal: event.total,
        presetName: presetNames[event.presetIndex] ?? base.presetName,
        configIndex: 0,
        configTotal: 0,
        completedConfigsInPreset: 0,
        currentConfigId: null,
        phase: null,
        phaseCurrent: 0,
        phaseTotal: 0,
        cooldownRemainingMs: null,
      };
    case 'preset-done':
      return {
        ...base,
        currentConfigId: null,
        phase: null,
        phaseCurrent: 0,
        phaseTotal: 0,
        cooldownRemainingMs: null,
      };
    case 'config-event': {
      const inner = event.event;
      if (inner.kind === 'config-start') {
        return {
          ...base,
          currentConfigId: inner.configId,
          configIndex: inner.index,
          configTotal: inner.total,
          phase: null,
          phaseCurrent: 0,
          phaseTotal: 0,
          cooldownRemainingMs: null,
        };
      }
      if (inner.kind === 'phase') {
        return {
          ...base,
          currentConfigId: inner.configId,
          phase: inner.phase,
          phaseCurrent: inner.current,
          phaseTotal: inner.total,
          cooldownRemainingMs: null,
        };
      }
      if (inner.kind === 'config-done') {
        return {
          ...base,
          completedConfigsInPreset: base.completedConfigsInPreset + 1,
          currentConfigId: null,
          phase: null,
          phaseCurrent: 0,
          phaseTotal: 0,
        };
      }
      return base;
    }
    case 'cooldown':
      return {
        ...base,
        cooldownRemainingMs: event.remainingMs,
        currentConfigId: null,
        phase: null,
        phaseCurrent: 0,
        phaseTotal: 0,
      };
    case 'campaign-done':
    case 'campaign-aborted':
      return base;
  }
}

function defaultRunId(): string {
  const g = globalThis as unknown as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 11)}`;
}

async function defaultSha256Hex(input: string): Promise<string> {
  const cryptoObj = (globalThis as { crypto?: { subtle?: SubtleCrypto } }).crypto;
  if (!cryptoObj?.subtle) {
    // Non-crypto fallback — deterministic but not secure; adequate for
    // checkpoint-integrity purposes where the payload is already local.
    let hash = 0x811c9dc5;
    for (let i = 0; i < input.length; i++) {
      hash ^= input.charCodeAt(i);
      hash = (hash * 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, '0');
  }
  const digest = await cryptoObj.subtle.digest('SHA-256', new TextEncoder().encode(input));
  const bytes = new Uint8Array(digest);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i]!.toString(16).padStart(2, '0');
  }
  return out;
}

function savedRunToExperimentResults(run: SavedRun): ExperimentResults {
  const byConfig = new Map<string, MeasurementRecord[]>();
  for (const m of run.measurements) {
    const list = byConfig.get(m.configId) ?? [];
    list.push({
      timings: {
        transferInMs: m.transferInMs,
        computeMs: m.computeMs,
        transferOutMs: m.transferOutMs,
      },
      heap: {
        heapBefore: m.heapBefore,
        heapAfter: m.heapAfter,
        peakHeap: m.peakHeap,
        wasmMemoryBytes: m.wasmMemoryBytes ?? null,
        wasmMemoryGrowth: m.wasmMemoryGrowth ?? null,
      },
      gcDuring: m.gcDuring ?? null,
    });
    byConfig.set(m.configId, list);
  }
  const configs = new Map<string, ConfigResult>();
  for (const sc of run.configs) {
    const measurements = byConfig.get(sc.configId) ?? [];
    const base: ConfigResult = {
      config: sc.config,
      stats: sc.stats,
      measurements,
      outlierFlags: sc.outlierFlags,
      outputHash: sc.outputHash,
      outputBytes: new Uint8Array(0),
      parityStatus: sc.parityStatus,
      status: sc.status,
      contended: sc.contended ?? false,
      thermalTrend: sc.thermalTrend ?? null,
      normality: sc.normality ?? null,
    };
    configs.set(sc.configId, sc.error !== undefined ? { ...base, error: sc.error } : base);
  }
  return {
    configs,
    initialContention: null,
    groupComparisons: run.run.groupComparisons ?? [],
  };
}

/**
 * Consume the benchmark context. Throws if called outside a
 * `<BenchmarkProvider>` — that's a programming error, not a runtime case.
 */
export function useBenchmark(): BenchmarkContextValue {
  const value = useContext(BenchmarkContext);
  if (!value) {
    throw new Error('useBenchmark() must be used inside a <BenchmarkProvider>');
  }
  return value;
}
