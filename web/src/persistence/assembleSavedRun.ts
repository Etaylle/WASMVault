import type { ExperimentResults } from '../experiment/ExperimentController';
import type { MatrixParams } from '../experiment/TestMatrix';

import type { PreFlightReport } from '../experiment/preFlight';

import type { AppVersion } from './appVersion';
import type {
  SavedRun,
  StoredConfigResult,
  StoredEnvironment,
  StoredMeasurement,
  StoredRun,
} from './schemas';

export interface AssembleRunInput {
  readonly experiment: ExperimentResults;
  readonly environment: StoredEnvironment;
  readonly runId: string;
  readonly createdAt: number;
  readonly masterSeed: number;
  readonly matrixParamsSnapshot: MatrixParams;
  readonly appVersion: AppVersion | null;
  /** `runId` of the source run when this is a replay; `null` otherwise. */
  readonly replayOf?: string | null;
  /** Pre-flight checklist result, captured at the modal before the run. */
  readonly preFlight?: PreFlightReport | null;
  /** Campaign id when this run was driven by the campaign orchestrator. */
  readonly campaignId?: string | null;
}

/**
 * Pure translation from the live `ExperimentResults` produced by
 * `ExperimentController.run(...)` into the storable `SavedRun` shape. No IDB,
 * no async. Flattens the per-config `measurements` arrays into one unified
 * list so the persistence layer can stream them row-by-row on export.
 */
export function assembleSavedRun(input: AssembleRunInput): SavedRun {
  const run: StoredRun = {
    id: input.runId,
    createdAt: input.createdAt,
    environmentId: input.environment.id,
    masterSeed: input.masterSeed,
    matrixParamsSnapshot: input.matrixParamsSnapshot,
    appVersion: input.appVersion,
    replayOf: input.replayOf ?? null,
    groupComparisons: input.experiment.groupComparisons,
    preFlight: input.preFlight ?? null,
    campaignId: input.campaignId ?? null,
  };

  const configs: StoredConfigResult[] = [];
  const measurements: StoredMeasurement[] = [];

  for (const result of input.experiment.configs.values()) {
    const base = {
      runId: input.runId,
      configId: result.config.id,
      config: result.config,
      stats: result.stats,
      outlierFlags: [...result.outlierFlags],
      outputHash: result.outputHash,
      parityStatus: result.parityStatus,
      status: result.status,
      contended: result.contended,
      thermalTrend: result.thermalTrend,
      normality: result.normality,
    };
    const stored: StoredConfigResult =
      result.error !== undefined ? { ...base, error: result.error } : base;
    configs.push(stored);

    result.measurements.forEach((m, iteration) => {
      measurements.push({
        runId: input.runId,
        configId: result.config.id,
        iteration,
        transferInMs: m.timings.transferInMs,
        computeMs: m.timings.computeMs,
        transferOutMs: m.timings.transferOutMs,
        heapBefore: m.heap.heapBefore,
        heapAfter: m.heap.heapAfter,
        peakHeap: m.heap.peakHeap,
        gcDuring: m.gcDuring,
        wasmMemoryBytes: m.heap.wasmMemoryBytes,
        wasmMemoryGrowth: m.heap.wasmMemoryGrowth,
      });
    });
  }

  return {
    run,
    environment: input.environment,
    configs,
    measurements,
  };
}
