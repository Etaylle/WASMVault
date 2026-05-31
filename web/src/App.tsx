import { useEffect, useState } from 'react';

import { BenchmarkProvider } from './context/BenchmarkContext';
import { FileManagerProvider } from './context/FileManagerContext';
import { TelemetryProvider, useTelemetry } from './context/TelemetryContext';
import type { CampaignRepository } from './experiment/campaigns';
import type { FilesRepository } from './persistence/FilesRepository';
import { IndexedDBFilesRepository } from './persistence/IndexedDBFilesRepository';
import { IndexedDBRunRepository } from './persistence/IndexedDBRunRepository';
import { IndexedDBTelemetryRepository } from './persistence/IndexedDBTelemetryRepository';
import type { RunRepository } from './persistence/RunRepository';
import type { TelemetryRepository } from './persistence/TelemetryRepository';
import { parseRoute } from './router/routes';
import { useHashRoute } from './router/useHashRoute';
import { BenchmarkView } from './views/BenchmarkView';
import { FileManagerView } from './views/FileManagerView';
import { ReplayView } from './views/ReplayView';

import './App.css';

export function App() {
  const [filesRepo, setFilesRepo] = useState<FilesRepository | null>(null);
  const [runRepo, setRunRepo] = useState<RunRepository | null>(null);
  const [campaignRepo, setCampaignRepo] = useState<CampaignRepository | null>(null);
  const [telemetryRepo, setTelemetryRepo] = useState<TelemetryRepository | null>(null);
  const [repoError, setRepoError] = useState<string | null>(null);
  const route = useHashRoute();

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      IndexedDBFilesRepository.open(),
      IndexedDBRunRepository.open(),
      IndexedDBTelemetryRepository.open(),
    ])
      .then(([files, runs, telemetry]) => {
        if (cancelled) return;
        setFilesRepo(files);
        setRunRepo(runs);
        setCampaignRepo(runs.campaignRepository());
        setTelemetryRepo(telemetry);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setRepoError(err instanceof Error ? err.message : String(err));
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (repoError) {
    return (
      <div className="app-bootstrap">
        <div className="alert alert--danger" role="alert">
          <strong>Storage init failed</strong>
          <p>{repoError}</p>
        </div>
      </div>
    );
  }
  if (!filesRepo || !runRepo) {
    return (
      <div className="app-bootstrap">
        <p role="status" className="state-loading">
          Loading storage…
        </p>
      </div>
    );
  }
  const parsed = parseRoute(route);
  return (
    <TelemetryProvider repository={telemetryRepo}>
      <AppRouter
        parsed={parsed}
        filesRepo={filesRepo}
        runRepo={runRepo}
        campaignRepo={campaignRepo}
      />
    </TelemetryProvider>
  );
}

function AppRouter(props: {
  readonly parsed: ReturnType<typeof parseRoute>;
  readonly filesRepo: FilesRepository;
  readonly runRepo: RunRepository;
  readonly campaignRepo: CampaignRepository | null;
}) {
  const { sink } = useTelemetry();
  if (props.parsed.kind === 'benchmark') {
    return (
      <BenchmarkProvider runRepository={props.runRepo} campaignRepository={props.campaignRepo}>
        <BenchmarkView />
      </BenchmarkProvider>
    );
  }
  if (props.parsed.kind === 'replay') {
    return <ReplayView runId={props.parsed.runId} runRepository={props.runRepo} />;
  }
  return (
    <FileManagerProvider repo={props.filesRepo} telemetrySink={sink}>
      <FileManagerView />
    </FileManagerProvider>
  );
}
