import { useEffect, useState } from 'react';

import { useBenchmark } from '../../context/BenchmarkContext';

export function RunProgressPanel() {
  const {
    state,
    currentConfigId,
    completedIds,
    totalConfigs,
    progress,
    cancelRun,
    error,
    activeCampaign,
    campaignLiveProgress,
    campaignStartedAt,
    abortCampaign,
  } = useBenchmark();

  if (activeCampaign && campaignLiveProgress) {
    return (
      <CampaignProgressSection
        label={activeCampaign.label}
        live={campaignLiveProgress}
        startedAt={campaignStartedAt}
        onAbort={abortCampaign}
      />
    );
  }

  if (state === 'idle' || state === 'done') return null;
  if (state === 'error') {
    return (
      <section className="run-progress" role="alert">
        <h2>Run failed</h2>
        <p>{error}</p>
      </section>
    );
  }

  const currentProgress = currentConfigId ? progress.get(currentConfigId) : null;
  const completed = completedIds.length;

  return (
    <section className="run-progress" aria-live="polite">
      <h2>Running benchmark</h2>
      <p>
        Config <strong>{Math.min(completed + 1, totalConfigs)}</strong> of{' '}
        <strong>{totalConfigs}</strong>
      </p>
      <progress value={completed} max={totalConfigs} aria-label="Overall progress" />
      {currentConfigId && (
        <p className="current-config">
          <strong>{currentConfigId}</strong>
          {currentProgress && (
            <>
              {' '}
              — <em>{currentProgress.phase}</em> {currentProgress.current}/{currentProgress.total}
            </>
          )}
        </p>
      )}
      <button type="button" className="btn btn--secondary" onClick={cancelRun}>
        Stop
      </button>
    </section>
  );
}

interface CampaignProgressProps {
  readonly label: string;
  readonly live: NonNullable<ReturnType<typeof useBenchmark>['campaignLiveProgress']>;
  readonly startedAt: number | null;
  readonly onAbort: () => void;
}

function CampaignProgressSection({ label, live, startedAt, onAbort }: CampaignProgressProps) {
  const elapsed = useElapsedSeconds(startedAt);
  const presetLabel = live.presetName ? ` (${live.presetName})` : '';
  const cooldownActive = live.cooldownRemainingMs !== null && live.cooldownRemainingMs > 0;
  const configCurrent = live.configTotal > 0 ? Math.min(live.configIndex + 1, live.configTotal) : 0;

  return (
    <section className="run-progress" aria-live="polite">
      <h2>
        {label}
        <span className="run-progress__elapsed"> · elapsed {formatDuration(elapsed)}</span>
      </h2>
      <p>
        Preset <strong>{live.presetIndex + 1}</strong> of <strong>{live.presetTotal}</strong>
        {presetLabel}
      </p>
      <progress
        value={live.presetIndex}
        max={live.presetTotal}
        aria-label="Campaign preset progress"
      />

      {live.configTotal > 0 && (
        <>
          <p>
            Config <strong>{configCurrent}</strong> of <strong>{live.configTotal}</strong>
            {' · '}
            <small>{live.completedConfigsInPreset} done in this preset</small>
          </p>
          <progress
            value={live.completedConfigsInPreset}
            max={live.configTotal}
            aria-label="Configs completed in current preset"
          />
        </>
      )}

      {live.currentConfigId && (
        <p className="current-config">
          <strong>{live.currentConfigId}</strong>
          {live.phase && (
            <>
              {' '}
              — <em>{live.phase}</em> {live.phaseCurrent}/{live.phaseTotal}
            </>
          )}
        </p>
      )}

      {cooldownActive && (
        <p className="run-progress__cooldown">
          Cool-down between presets — <strong>{Math.ceil(live.cooldownRemainingMs! / 1000)}s</strong>{' '}
          remaining
        </p>
      )}

      <p className="run-progress__hint">
        <small>
          Configs extend adaptively until the 95 % CI width drops below the threshold; preset
          duration depends on observed variance.
        </small>
      </p>

      <button type="button" className="btn btn--secondary" onClick={onAbort}>
        Abort campaign
      </button>
    </section>
  );
}

function useElapsedSeconds(startedAt: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (startedAt === null) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [startedAt]);
  if (startedAt === null) return 0;
  return Math.max(0, Math.floor((now - startedAt) / 1000));
}

function formatDuration(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (h > 0) return `${h}h ${pad(m)}m ${pad(s)}s`;
  if (m > 0) return `${m}m ${pad(s)}s`;
  return `${s}s`;
}

function pad(n: number): string {
  return n.toString().padStart(2, '0');
}
