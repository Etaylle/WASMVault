/**
 * Telemetry persistence contract (Phase 13).
 *
 * This interface lives in its own file, separate from the benchmark
 * run repository, so the telemetry data path never shares a test
 * seam or mock stub with controlled measurements. A
 * `RunRepository` cannot be substituted for a `TelemetryRepository`
 * and vice versa.
 */

import type { StoredEnvironment } from './schemas';
import type { TelemetryConsent, TelemetryEntry, TelemetrySession } from '../telemetry/types';

export interface TelemetryRepository {
  /** Record the one-time consent event. Subsequent calls overwrite. */
  recordConsent(consent: TelemetryConsent): Promise<void>;
  revokeConsent(): Promise<void>;
  getConsent(): Promise<TelemetryConsent | null>;

  startSession(session: TelemetrySession, environment: StoredEnvironment): Promise<void>;
  endSession(sessionId: string, endedAt: number): Promise<void>;
  listSessions(): Promise<readonly TelemetrySession[]>;
  getEnvironment(environmentId: string): Promise<StoredEnvironment | null>;

  addEntry(entry: TelemetryEntry): Promise<void>;
  listEntries(): Promise<readonly TelemetryEntry[]>;
  listEntriesBySession(sessionId: string): Promise<readonly TelemetryEntry[]>;
  deleteEntry(id: string): Promise<void>;
  clearAll(): Promise<void>;
}
