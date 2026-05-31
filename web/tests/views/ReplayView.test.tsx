import '@testing-library/jest-dom/vitest';

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { RunnerFactory } from '../../src/experiment/BenchmarkRunner';
import { InlineWorkerRunner } from '../../src/experiment/InlineWorkerRunner';
import type { RunOneConfigDeps } from '../../src/experiment/runOneConfig';
import { InMemoryRunRepository } from '../../src/persistence/InMemoryRunRepository';
import { ReplayView } from '../../src/views/ReplayView';
import { makeFakeSavedRun } from '../helpers/fakeRun';

const stableDeps: RunOneConfigDeps = {
  // Deterministic timings so the replay draws from the same "distribution"
  // as the original fake run.
  execute: () => ({
    output: new Uint8Array([1]),
    timings: { transferInMs: 0.5, computeMs: 5.0, transferOutMs: 0.25 },
    heap: {
      heapBefore: null,
      heapAfter: null,
      peakHeap: null,
      wasmMemoryBytes: null,
      wasmMemoryGrowth: null,
    },
  }),
  sleep: () => Promise.resolve(),
  hash: (b) => new Uint8Array(32).fill(b[0] ?? 0),
};

const stableFactory: RunnerFactory = () => new InlineWorkerRunner(stableDeps);

let nextId = 0;
const stableRunId = () => `replay-run-${++nextId}`;

describe('ReplayView', () => {
  const globals = globalThis as { crossOriginIsolated?: boolean };
  const originalCoi = globals.crossOriginIsolated;

  beforeEach(() => {
    globals.crossOriginIsolated = true;
    nextId = 0;
  });

  afterEach(() => {
    cleanup();
    if (originalCoi === undefined) {
      delete globals.crossOriginIsolated;
    } else {
      globals.crossOriginIsolated = originalCoi;
    }
  });

  it('renders a not-found error when the runId does not exist', async () => {
    const repo = new InMemoryRunRepository();
    render(<ReplayView runId="missing" runRepository={repo} makeRunner={stableFactory} />);
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/not found/i);
    });
  });

  it('loads the source run, starts a replay, and saves it with replayOf', async () => {
    const repo = new InMemoryRunRepository();
    const original = makeFakeSavedRun({ runId: 'original-1' });
    await repo.saveRun(original);

    const user = userEvent.setup();
    render(
      <ReplayView
        runId="original-1"
        runRepository={repo}
        makeRunner={stableFactory}
        generateRunId={stableRunId}
      />,
    );

    // Summary renders after load.
    await waitFor(() => {
      expect(screen.getByText(/Replay of original-1/)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /start replay/i }));

    // Comparison table appears once the replay finishes + is saved.
    await waitFor(() => {
      expect(screen.getByRole('table', { name: /original vs\. replay/i })).toBeInTheDocument();
    });

    // A new saved run should exist in the repo with replayOf set.
    const runs = await repo.listRuns();
    expect(runs).toHaveLength(2);
    const replaySaved = await repo.getRun('replay-run-1');
    expect(replaySaved?.run.replayOf).toBe('original-1');
    expect(replaySaved?.run.masterSeed).toBe(original.run.masterSeed);
  });
});
