/**
 * Campaign orchestration (Phase 14.4).
 *
 * A "campaign" is a user-defined sequence of benchmark presets that
 * run back-to-back, survive browser reloads via IndexedDB
 * checkpointing, honour a cool-down between presets, and respect
 * adaptive stopping rules (CI-width or power-based) inside each
 * measurement config. Every child `SavedRun` is tagged with the
 * campaign id so cross-session analysis can group them.
 *
 * The orchestrator itself is UI-agnostic: it takes injected factories
 * + repositories, surfaces progress via callbacks, and is driven by
 * the benchmark view. Tests plug in `InMemoryRunRepository` +
 * in-memory campaign repository + inline runner so the queue runs
 * synchronously end-to-end.
 */

import type { PresetName } from './matrixPresets';
import { presetMatrix } from './matrixPresets';
import type { PreFlightReport } from './preFlight';
import type { BenchmarkRunner } from './BenchmarkRunner';
import { ExperimentController, type ControllerProgressEvent } from './ExperimentController';
import { generateMatrix, type Category, type EngineKind } from './TestMatrix';

export interface AdaptiveStoppingRules {
  /**
   * Stop escalating measurements when the median's relative 95 % CI
   * width (high − low) / median drops below this threshold. 0 disables
   * CI-based stopping.
   */
  readonly relCiWidthThreshold: number;
  /**
   * Stop when Noether power at the observed Cliff's δ meets or exceeds
   * this target for every paired JS↔Wasm group. 0 disables
   * power-based stopping.
   */
  readonly powerThreshold: number;
  /**
   * Hard cap on per-config measurement runs. Honoured regardless of
   * the CI / power criteria.
   */
  readonly maxIterations: number;
}

export const DEFAULT_ADAPTIVE_RULES: AdaptiveStoppingRules = {
  relCiWidthThreshold: 0.05,
  powerThreshold: 0.9,
  maxIterations: 500,
};

export interface CampaignDefinition {
  readonly presets: readonly PresetName[];
  readonly masterSeed: number;
  readonly categories: readonly Category[];
  readonly engines: readonly EngineKind[];
  readonly preFlight: PreFlightReport;
  readonly adaptiveStopping: AdaptiveStoppingRules | null;
  /** Seconds of cool-down between presets (separate from per-iteration cool-down). */
  readonly presetCooldownSeconds: number;
}

export interface CampaignProgress {
  /** Zero-based index of the next preset that still needs to run. */
  readonly nextPresetIndex: number;
  readonly completedRunIds: readonly string[];
  readonly updatedAt: number;
  /** SHA-256 of the canonical progress shape — verifies checkpoint integrity. */
  readonly stateSha: string;
}

export type CampaignStatus = 'running' | 'completed' | 'aborted';

export interface StoredCampaign {
  readonly id: string;
  readonly createdAt: number;
  readonly label: string;
  readonly definition: CampaignDefinition;
  readonly progress: CampaignProgress;
  readonly status: CampaignStatus;
  readonly completedAt: number | null;
}

export interface CampaignRepository {
  create(campaign: StoredCampaign): Promise<void>;
  update(id: string, patch: Partial<StoredCampaign>): Promise<void>;
  get(id: string): Promise<StoredCampaign | null>;
  list(): Promise<StoredCampaign[]>;
  delete(id: string): Promise<void>;
}

export type CampaignEvent =
  | { readonly kind: 'preset-start'; readonly presetIndex: number; readonly total: number }
  | { readonly kind: 'preset-done'; readonly presetIndex: number; readonly savedRunId: string }
  | { readonly kind: 'config-event'; readonly event: ControllerProgressEvent }
  | { readonly kind: 'cooldown'; readonly remainingMs: number }
  | { readonly kind: 'campaign-done'; readonly savedRunIds: readonly string[] }
  | { readonly kind: 'campaign-aborted'; readonly reason: string };

export interface RunAndSave {
  /**
   * Execute a single preset as part of the campaign. Implementers drive
   * the `ExperimentController` however they like and persist the
   * resulting `SavedRun`, returning its id. The orchestrator then
   * attaches the campaign id and updates checkpoints.
   */
  (
    preset: PresetName,
    definition: CampaignDefinition,
    campaignId: string,
    signal: AbortSignal,
    onControllerEvent: (event: ControllerProgressEvent) => void,
  ): Promise<string>;
}

export interface OrchestratorDeps {
  readonly repository: CampaignRepository;
  readonly runAndSave: RunAndSave;
  /**
   * Swappable sleeper — tests can collapse cool-downs to zero. Must
   * respect the abort signal: on abort, resolve immediately (or
   * reject; the orchestrator treats both as "cool-down aborted").
   */
  readonly sleep: (ms: number, signal: AbortSignal) => Promise<void>;
  readonly clock: { now(): number };
  /** Hash over a canonical form of `CampaignProgress` — used for integrity checks. */
  readonly sha256Hex: (input: string) => Promise<string>;
}

export class CampaignOrchestrator {
  private readonly abort = new AbortController();

  constructor(
    private readonly deps: OrchestratorDeps,
    private readonly onEvent: (event: CampaignEvent) => void,
  ) {}

  abortCampaign(reason = 'user-cancelled'): void {
    this.abort.abort(new Error(reason));
  }

  async run(campaignId: string): Promise<readonly string[]> {
    const existing = await this.deps.repository.get(campaignId);
    if (!existing) throw new Error(`campaign ${campaignId} not found`);
    if (existing.status === 'completed') return existing.progress.completedRunIds;
    if (existing.status === 'aborted') {
      throw new Error(`campaign ${campaignId} was aborted (${existing.status})`);
    }

    let progress = existing.progress;
    const savedRunIds: string[] = [...progress.completedRunIds];
    const total = existing.definition.presets.length;
    const signal = this.abort.signal;

    try {
      for (let i = progress.nextPresetIndex; i < total; i++) {
        if (signal.aborted) break;
        const preset = existing.definition.presets[i]!;
        this.onEvent({ kind: 'preset-start', presetIndex: i, total });
        const savedRunId = await this.deps.runAndSave(
          preset,
          existing.definition,
          existing.id,
          signal,
          (controllerEvent) => this.onEvent({ kind: 'config-event', event: controllerEvent }),
        );
        savedRunIds.push(savedRunId);
        progress = await this.writeProgress(existing.id, {
          nextPresetIndex: i + 1,
          completedRunIds: savedRunIds,
        });
        this.onEvent({ kind: 'preset-done', presetIndex: i, savedRunId });
        if (i < total - 1) {
          await this.coolDown(existing.definition.presetCooldownSeconds * 1000, signal);
        }
      }
      if (signal.aborted) {
        await this.deps.repository.update(existing.id, {
          status: 'aborted',
          completedAt: this.deps.clock.now(),
        });
        this.onEvent({ kind: 'campaign-aborted', reason: signalReason(signal) });
        return savedRunIds;
      }
      await this.deps.repository.update(existing.id, {
        status: 'completed',
        completedAt: this.deps.clock.now(),
      });
      this.onEvent({ kind: 'campaign-done', savedRunIds });
      return savedRunIds;
    } catch (err) {
      await this.deps.repository.update(existing.id, {
        status: 'aborted',
        completedAt: this.deps.clock.now(),
      });
      this.onEvent({
        kind: 'campaign-aborted',
        reason: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  }

  private async writeProgress(
    campaignId: string,
    next: { nextPresetIndex: number; completedRunIds: readonly string[] },
  ): Promise<CampaignProgress> {
    const updatedAt = this.deps.clock.now();
    const canonical = JSON.stringify({
      nextPresetIndex: next.nextPresetIndex,
      completedRunIds: next.completedRunIds,
      updatedAt,
    });
    const stateSha = await this.deps.sha256Hex(canonical);
    const progress: CampaignProgress = {
      nextPresetIndex: next.nextPresetIndex,
      completedRunIds: next.completedRunIds,
      updatedAt,
      stateSha,
    };
    await this.deps.repository.update(campaignId, { progress });
    return progress;
  }

  private async coolDown(totalMs: number, signal: AbortSignal): Promise<void> {
    if (totalMs <= 0) return;
    const step = Math.min(1000, totalMs);
    let remaining = totalMs;
    while (remaining > 0 && !signal.aborted) {
      this.onEvent({ kind: 'cooldown', remainingMs: remaining });
      const chunk = Math.min(step, remaining);
      await this.deps.sleep(chunk, signal);
      remaining -= chunk;
    }
  }
}

function signalReason(signal: AbortSignal): string {
  const reason = signal.reason;
  if (reason instanceof Error) return reason.message;
  if (typeof reason === 'string') return reason;
  return 'aborted';
}

/**
 * Helper used by the production `runAndSave` implementation: expands a
 * preset name into a concrete matrix under the campaign's filters and
 * base seed. Kept here so tests can build matrices without pulling
 * in the BenchmarkContext.
 */
export function buildCampaignMatrix(
  preset: PresetName,
  definition: CampaignDefinition,
): ReturnType<typeof generateMatrix> {
  const matrixParams = presetMatrix(
    preset,
    { categories: definition.categories, engines: definition.engines },
    definition.masterSeed,
  );
  return generateMatrix(matrixParams);
}

/**
 * Shorthand for wiring the production orchestrator — the BenchmarkContext
 * hands the ExperimentController and the persistence layer into this
 * and gets back a `runAndSave` suitable for `OrchestratorDeps`.
 */
export type RunnerFactoryForCampaign = () => BenchmarkRunner;

export type { ControllerProgressEvent };
export { ExperimentController };
