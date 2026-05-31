import { useBenchmark } from '../../context/BenchmarkContext';

export function RunHistoryPanel() {
  const { history, loadRun, currentRunId } = useBenchmark();
  if (history.length === 0) return null;
  return (
    <aside className="run-history">
      <h3>Past runs ({history.length})</h3>
      <ul>
        {history.map((meta) => (
          <li key={meta.runId} className={meta.runId === currentRunId ? 'active' : undefined}>
            <button
              type="button"
              className="btn btn--ghost run-history__entry"
              onClick={() => void loadRun(meta.runId)}
            >
              <time dateTime={new Date(meta.createdAt).toISOString()}>
                {new Date(meta.createdAt).toLocaleString()}
              </time>
              <br />
              <small>
                {meta.configCount} configs · seed {meta.masterSeed}
              </small>
            </button>
            <a
              className="replay-link"
              href={`#/replay?run=${encodeURIComponent(meta.runId)}`}
              aria-label={`Replay run ${meta.runId}`}
            >
              Replay
            </a>
          </li>
        ))}
      </ul>
    </aside>
  );
}
