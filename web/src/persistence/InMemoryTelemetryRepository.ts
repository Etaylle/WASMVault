import type { StoredEnvironment } from './schemas';
import type { TelemetryRepository } from './TelemetryRepository';
import type { TelemetryConsent, TelemetryEntry, TelemetrySession } from '../telemetry/types';

/**
 * In-memory implementation used by tests — mirrors the IndexedDB one
 * exactly, no additional behaviour.
 */
export class InMemoryTelemetryRepository implements TelemetryRepository {
  private consent: TelemetryConsent | null = null;
  private readonly sessions = new Map<string, TelemetrySession>();
  private readonly environments = new Map<string, StoredEnvironment>();
  private readonly entries = new Map<string, TelemetryEntry>();

  async recordConsent(consent: TelemetryConsent): Promise<void> {
    this.consent = consent;
  }

  async revokeConsent(): Promise<void> {
    this.consent = null;
  }

  async getConsent(): Promise<TelemetryConsent | null> {
    return this.consent;
  }

  async startSession(session: TelemetrySession, environment: StoredEnvironment): Promise<void> {
    this.sessions.set(session.id, session);
    this.environments.set(environment.id, environment);
  }

  async endSession(sessionId: string, endedAt: number): Promise<void> {
    const existing = this.sessions.get(sessionId);
    if (!existing) return;
    this.sessions.set(sessionId, { ...existing, endedAt });
  }

  async listSessions(): Promise<readonly TelemetrySession[]> {
    return [...this.sessions.values()].sort((a, b) => b.startedAt - a.startedAt);
  }

  async getEnvironment(environmentId: string): Promise<StoredEnvironment | null> {
    return this.environments.get(environmentId) ?? null;
  }

  async addEntry(entry: TelemetryEntry): Promise<void> {
    this.entries.set(entry.id, entry);
  }

  async listEntries(): Promise<readonly TelemetryEntry[]> {
    return [...this.entries.values()].sort((a, b) => a.timestamp - b.timestamp);
  }

  async listEntriesBySession(sessionId: string): Promise<readonly TelemetryEntry[]> {
    return [...this.entries.values()]
      .filter((e) => e.sessionId === sessionId)
      .sort((a, b) => a.timestamp - b.timestamp);
  }

  async deleteEntry(id: string): Promise<void> {
    this.entries.delete(id);
  }

  async clearAll(): Promise<void> {
    this.consent = null;
    this.sessions.clear();
    this.environments.clear();
    this.entries.clear();
  }
}
