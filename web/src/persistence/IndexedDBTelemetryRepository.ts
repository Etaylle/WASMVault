/**
 * IndexedDB-backed telemetry repository (Phase 13).
 *
 * Stored in a **separate database** from benchmark runs — not merely
 * a separate object store. The stronger isolation means the
 * researcher can `indexedDB.deleteDatabase('wasmvault-telemetry')`
 * in devtools to nuke naturalistic data without touching controlled
 * measurements, and the type-level TelemetryRepository can never be
 * substituted for a RunRepository at any layer of the app.
 */

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

import type { TelemetryRepository } from './TelemetryRepository';
import type { StoredEnvironment } from './schemas';
import type { TelemetryConsent, TelemetryEntry, TelemetrySession } from '../telemetry/types';
import { TELEMETRY_SCHEMA_VERSION } from '../telemetry/types';

export const DEFAULT_TELEMETRY_DB_NAME = 'wasmvault-telemetry';
const CONSENT_KEY = 'consent';

interface TelemetryDbSchema extends DBSchema {
  consent: {
    key: string;
    value: TelemetryConsent & { readonly key: string };
  };
  sessions: {
    key: string;
    value: TelemetrySession;
    indexes: { byStartedAt: number };
  };
  environments: {
    key: string;
    value: StoredEnvironment;
  };
  entries: {
    key: string;
    value: TelemetryEntry;
    indexes: { bySessionId: string; byTimestamp: number };
  };
}

export class IndexedDBTelemetryRepository implements TelemetryRepository {
  constructor(private readonly db: IDBPDatabase<TelemetryDbSchema>) {}

  static async open(
    name: string = DEFAULT_TELEMETRY_DB_NAME,
  ): Promise<IndexedDBTelemetryRepository> {
    const db = await openDB<TelemetryDbSchema>(name, TELEMETRY_SCHEMA_VERSION, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          db.createObjectStore('consent', { keyPath: 'key' });
          const sessions = db.createObjectStore('sessions', { keyPath: 'id' });
          sessions.createIndex('byStartedAt', 'startedAt');
          db.createObjectStore('environments', { keyPath: 'id' });
          const entries = db.createObjectStore('entries', { keyPath: 'id' });
          entries.createIndex('bySessionId', 'sessionId');
          entries.createIndex('byTimestamp', 'timestamp');
        }
      },
    });
    return new IndexedDBTelemetryRepository(db);
  }

  close(): void {
    this.db.close();
  }

  async recordConsent(consent: TelemetryConsent): Promise<void> {
    await this.db.put('consent', { ...consent, key: CONSENT_KEY });
  }

  async revokeConsent(): Promise<void> {
    await this.db.delete('consent', CONSENT_KEY);
  }

  async getConsent(): Promise<TelemetryConsent | null> {
    const row = await this.db.get('consent', CONSENT_KEY);
    if (!row) return null;
    return { grantedAt: row.grantedAt, consentVersion: row.consentVersion };
  }

  async startSession(session: TelemetrySession, environment: StoredEnvironment): Promise<void> {
    const tx = this.db.transaction(['sessions', 'environments'], 'readwrite');
    await tx.objectStore('environments').put(environment);
    await tx.objectStore('sessions').put(session);
    await tx.done;
  }

  async endSession(sessionId: string, endedAt: number): Promise<void> {
    const existing = await this.db.get('sessions', sessionId);
    if (!existing) return;
    await this.db.put('sessions', { ...existing, endedAt });
  }

  async listSessions(): Promise<readonly TelemetrySession[]> {
    const all = await this.db.getAll('sessions');
    return all.sort((a, b) => b.startedAt - a.startedAt);
  }

  async getEnvironment(environmentId: string): Promise<StoredEnvironment | null> {
    return (await this.db.get('environments', environmentId)) ?? null;
  }

  async addEntry(entry: TelemetryEntry): Promise<void> {
    await this.db.put('entries', entry);
  }

  async listEntries(): Promise<readonly TelemetryEntry[]> {
    const all = await this.db.getAll('entries');
    return all.sort((a, b) => a.timestamp - b.timestamp);
  }

  async listEntriesBySession(sessionId: string): Promise<readonly TelemetryEntry[]> {
    const all = await this.db.getAllFromIndex('entries', 'bySessionId', sessionId);
    return all.sort((a, b) => a.timestamp - b.timestamp);
  }

  async deleteEntry(id: string): Promise<void> {
    await this.db.delete('entries', id);
  }

  async clearAll(): Promise<void> {
    const tx = this.db.transaction(['consent', 'sessions', 'environments', 'entries'], 'readwrite');
    await tx.objectStore('consent').clear();
    await tx.objectStore('sessions').clear();
    await tx.objectStore('environments').clear();
    await tx.objectStore('entries').clear();
    await tx.done;
  }
}
