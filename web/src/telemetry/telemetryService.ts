/**
 * Telemetry service (Phase 13). Manages the opt-in consent lifecycle,
 * the per-browser-session grouping, and the "sink" closure that the
 * FileService calls whenever it performs a measurable action.
 *
 * All writes are no-ops when consent is absent or the user has
 * toggled telemetry off. Consent and session state persist to the
 * separate `wasmvault-telemetry` IndexedDB database via
 * `TelemetryRepository`.
 */

import type { TelemetryRepository } from '../persistence/TelemetryRepository';
import { captureFingerprint } from '../persistence/EnvironmentFingerprint';
import type { StoredEnvironment } from '../persistence/schemas';

import type { TelemetryAction, TelemetryConsent, TelemetryEntry, TelemetrySession } from './types';

export interface TelemetrySinkPayload {
  readonly action: TelemetryAction;
  readonly algorithm: string;
  readonly engine: TelemetryEntry['engine'];
  readonly inputSize: number;
  readonly durationMs: number;
}

/** Minimal surface the FileService depends on. No consent semantics — the service checks consent before calling. */
export interface TelemetrySink {
  record(payload: TelemetrySinkPayload): void;
}

export interface TelemetryServiceDeps {
  readonly repository: TelemetryRepository;
  readonly generateId: () => string;
  readonly clock: { now(): number };
  readonly captureEnvironment: () => Promise<StoredEnvironment>;
}

/** Highest-level state exposed to the React context. */
export interface TelemetryStatus {
  readonly consentGranted: boolean;
  readonly enabled: boolean;
  readonly sessionId: string | null;
  readonly entryCount: number;
}

export class TelemetryService {
  private session: TelemetrySession | null = null;
  private consentCache: TelemetryConsent | null = null;
  private enabled = false;

  constructor(private readonly deps: TelemetryServiceDeps) {}

  async load(): Promise<TelemetryStatus> {
    this.consentCache = await this.deps.repository.getConsent();
    const sessions = await this.deps.repository.listSessions();
    this.session = sessions.find((s) => s.endedAt === null) ?? null;
    const entries = await this.deps.repository.listEntries();
    this.enabled = Boolean(this.consentCache && this.session);
    return {
      consentGranted: Boolean(this.consentCache),
      enabled: this.enabled,
      sessionId: this.session?.id ?? null,
      entryCount: entries.length,
    };
  }

  async grantConsentAndEnable(): Promise<TelemetryStatus> {
    const consent: TelemetryConsent = {
      grantedAt: this.deps.clock.now(),
      consentVersion: 1,
    };
    await this.deps.repository.recordConsent(consent);
    this.consentCache = consent;
    await this.startSession();
    return this.load();
  }

  async revokeAndClear(): Promise<TelemetryStatus> {
    if (this.session) {
      await this.deps.repository.endSession(this.session.id, this.deps.clock.now());
    }
    await this.deps.repository.clearAll();
    this.consentCache = null;
    this.session = null;
    this.enabled = false;
    return this.load();
  }

  async disableForSession(): Promise<TelemetryStatus> {
    if (this.session) {
      await this.deps.repository.endSession(this.session.id, this.deps.clock.now());
    }
    this.session = null;
    this.enabled = false;
    return this.load();
  }

  async enable(): Promise<TelemetryStatus> {
    if (!this.consentCache) {
      throw new Error('telemetry requires consent first');
    }
    if (!this.session) await this.startSession();
    this.enabled = true;
    return this.load();
  }

  /**
   * Returns a sink closure the FileService can call. Every record
   * validates `enabled`/consent at call-time so revoking takes effect
   * immediately without invalidating the cached sink reference.
   */
  sink(): TelemetrySink {
    return {
      record: (payload) => {
        if (!this.enabled || !this.consentCache || !this.session) return;
        const entry: TelemetryEntry = {
          id: this.deps.generateId(),
          sessionId: this.session.id,
          timestamp: this.deps.clock.now(),
          action: payload.action,
          algorithm: payload.algorithm,
          engine: payload.engine,
          inputSize: payload.inputSize,
          durationMs: payload.durationMs,
        };
        void this.deps.repository.addEntry(entry);
      },
    };
  }

  private async startSession(): Promise<void> {
    const environment = await this.deps.captureEnvironment();
    const session: TelemetrySession = {
      id: this.deps.generateId(),
      startedAt: this.deps.clock.now(),
      endedAt: null,
      environmentId: environment.id,
    };
    await this.deps.repository.startSession(session, environment);
    this.session = session;
  }
}

export { captureFingerprint };
