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

import { captureFingerprint } from '../persistence/EnvironmentFingerprint';
import type { TelemetryRepository } from '../persistence/TelemetryRepository';
import type { StoredEnvironment } from '../persistence/schemas';
import {
  TelemetryService,
  type TelemetrySink,
  type TelemetryStatus,
} from '../telemetry/telemetryService';
import type { TelemetryEntry, TelemetrySession } from '../telemetry/types';

export interface TelemetryContextValue {
  readonly status: TelemetryStatus;
  readonly sink: TelemetrySink;
  readonly entries: readonly TelemetryEntry[];
  readonly sessions: readonly TelemetrySession[];
  readonly grantConsent: () => Promise<void>;
  readonly revokeAndClear: () => Promise<void>;
  readonly disableForSession: () => Promise<void>;
  readonly enable: () => Promise<void>;
  readonly deleteEntry: (id: string) => Promise<void>;
  readonly refresh: () => Promise<void>;
}

const TelemetryContext = createContext<TelemetryContextValue | null>(null);

export interface TelemetryProviderProps {
  readonly children: ReactNode;
  readonly repository: TelemetryRepository | null;
  readonly generateId?: () => string;
  readonly captureEnvironment?: () => Promise<StoredEnvironment>;
}

/**
 * Provides telemetry state + the sink closure every data-recording
 * site passes to the FileService. When the repository is absent
 * (e.g. a test view that doesn't need telemetry), the context
 * emits a safe no-op sink and "disabled" status.
 */
export function TelemetryProvider({
  children,
  repository,
  generateId = defaultId,
  captureEnvironment = captureFingerprint,
}: TelemetryProviderProps) {
  const [status, setStatus] = useState<TelemetryStatus>({
    consentGranted: false,
    enabled: false,
    sessionId: null,
    entryCount: 0,
  });
  const [entries, setEntries] = useState<readonly TelemetryEntry[]>([]);
  const [sessions, setSessions] = useState<readonly TelemetrySession[]>([]);
  const serviceRef = useRef<TelemetryService | null>(null);

  const service = useMemo(() => {
    if (!repository) return null;
    const s = new TelemetryService({
      repository,
      generateId,
      clock: { now: () => Date.now() },
      captureEnvironment,
    });
    serviceRef.current = s;
    return s;
  }, [repository, generateId, captureEnvironment]);

  const refresh = useCallback(async () => {
    if (!service || !repository) return;
    const s = await service.load();
    setStatus(s);
    setEntries(await repository.listEntries());
    setSessions(await repository.listSessions());
  }, [service, repository]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const grantConsent = useCallback(async () => {
    if (!service) return;
    await service.grantConsentAndEnable();
    await refresh();
  }, [service, refresh]);

  const revokeAndClear = useCallback(async () => {
    if (!service) return;
    await service.revokeAndClear();
    await refresh();
  }, [service, refresh]);

  const disableForSession = useCallback(async () => {
    if (!service) return;
    await service.disableForSession();
    await refresh();
  }, [service, refresh]);

  const enable = useCallback(async () => {
    if (!service) return;
    await service.enable();
    await refresh();
  }, [service, refresh]);

  const deleteEntry = useCallback(
    async (id: string) => {
      if (!repository) return;
      await repository.deleteEntry(id);
      await refresh();
    },
    [repository, refresh],
  );

  const sink: TelemetrySink = useMemo(() => {
    return {
      record: (payload) => {
        service?.sink().record(payload);
        // Light refresh so the dashboard reflects the new entry — but
        // not via `refresh()` which would re-fetch sessions etc.
        if (!repository) return;
        void repository.listEntries().then(setEntries);
      },
    };
  }, [service, repository]);

  const value = useMemo<TelemetryContextValue>(
    () => ({
      status,
      sink,
      entries,
      sessions,
      grantConsent,
      revokeAndClear,
      disableForSession,
      enable,
      deleteEntry,
      refresh,
    }),
    [
      status,
      sink,
      entries,
      sessions,
      grantConsent,
      revokeAndClear,
      disableForSession,
      enable,
      deleteEntry,
      refresh,
    ],
  );

  return <TelemetryContext.Provider value={value}>{children}</TelemetryContext.Provider>;
}

export function useTelemetry(): TelemetryContextValue {
  const value = useContext(TelemetryContext);
  if (!value) {
    throw new Error('useTelemetry() must be used inside a <TelemetryProvider>');
  }
  return value;
}

function defaultId(): string {
  const g = globalThis as unknown as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 11)}`;
}
