import '@testing-library/jest-dom/vitest';

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BenchmarkProvider } from '../../src/context/BenchmarkContext';
import { TelemetryProvider } from '../../src/context/TelemetryContext';
import type { RunnerFactory } from '../../src/experiment/BenchmarkRunner';
import { InlineWorkerRunner } from '../../src/experiment/InlineWorkerRunner';
import type { RunOneConfigDeps } from '../../src/experiment/runOneConfig';
import { InMemoryRunRepository } from '../../src/persistence/InMemoryRunRepository';
import type { StoredEnvironment } from '../../src/persistence/schemas';
import { BenchmarkView } from '../../src/views/BenchmarkView';

// Fake runner that "runs" every config instantly with synthetic timings.
const fakeDeps: RunOneConfigDeps = {
  execute: () => ({
    output: new Uint8Array([1]),
    timings: { transferInMs: 0.2, computeMs: 5, transferOutMs: 0.1 },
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

const fakeFactory: RunnerFactory = () => new InlineWorkerRunner(fakeDeps);

const fakeEnvironment: StoredEnvironment = {
  id: 'env-test',
  capturedAt: 0,
  userAgent: 'test',
  platform: 'test',
  cpuCores: 1,
  deviceMemoryGB: null,
  screenResolution: '0x0',
  devicePixelRatio: 1,
  wasmFeatures: { simd: false, threads: false, bulkMemory: false, referenceTypes: false },
  crossOriginIsolated: false,
  timerResolutionNs: null,
  contentionCv: null,
  contended: false,
  gcObserverAvailable: false,
};

let runIdCounter = 0;
function makeRunId(): string {
  runIdCounter += 1;
  return `run-test-${runIdCounter}`;
}

async function confirmPreFlight(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  // Tick every checkbox in the modal, then click "Confirm & start".
  await waitFor(() => {
    expect(screen.getByRole('dialog', { name: /pre-flight/i })).toBeInTheDocument();
  });
  const checkboxes = screen.getAllByRole('checkbox');
  for (const cb of checkboxes) {
    if (!(cb as HTMLInputElement).checked) await user.click(cb);
  }
  await user.click(screen.getByRole('button', { name: /confirm & start/i }));
}

function renderView(opts: { withHistory?: boolean } = {}) {
  const repo = opts.withHistory ? new InMemoryRunRepository() : null;
  return {
    repo,
    ...render(
      <TelemetryProvider repository={null}>
        <BenchmarkProvider
          makeRunner={fakeFactory}
          initialPreset="quick"
          runRepository={repo}
          captureEnvironment={async () => fakeEnvironment}
          generateRunId={makeRunId}
        >
          <BenchmarkView />
        </BenchmarkProvider>
      </TelemetryProvider>,
    ),
  };
}

describe('BenchmarkView — integration', () => {
  const globals = globalThis as { crossOriginIsolated?: boolean };
  const originalCoi = globals.crossOriginIsolated;

  beforeEach(() => {
    globals.crossOriginIsolated = true;
  });

  afterEach(() => {
    cleanup();
    if (originalCoi === undefined) {
      delete globals.crossOriginIsolated;
    } else {
      globals.crossOriginIsolated = originalCoi;
    }
  });

  it('renders the matrix config panel on first mount', () => {
    renderView();
    expect(screen.getByRole('heading', { name: /benchmark configuration/i })).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /start benchmark/i })).toBeInTheDocument();
  });

  it('blocks start + shows warning when cross-origin isolation is disabled', () => {
    globals.crossOriginIsolated = false;
    renderView();
    expect(screen.getByRole('alert')).toHaveTextContent(/Cross-origin isolation disabled/i);
    expect(screen.getByRole('button', { name: /start benchmark/i })).toBeDisabled();
  });

  it('disables start when no engines are selected', async () => {
    const user = userEvent.setup();
    renderView();
    // Uncheck JS, uncheck Wasm
    await user.click(screen.getByRole('checkbox', { name: /javascript/i }));
    await user.click(screen.getByRole('checkbox', { name: /webassembly/i }));
    expect(screen.getByRole('button', { name: /start benchmark/i })).toBeDisabled();
  });

  it('shows progress panel while running, then results panel when done', async () => {
    const user = userEvent.setup();
    renderView();
    const startButton = screen.getByRole('button', { name: /start benchmark/i });
    await user.click(startButton);
    await confirmPreFlight(user);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /results/i })).toBeInTheDocument();
    });
    // Results table should show at least one row per engine.
    expect(screen.getAllByRole('row').length).toBeGreaterThan(1);
  });

  it('reset button returns to idle after a run', async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole('button', { name: /start benchmark/i }));
    await confirmPreFlight(user);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /results/i })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /^reset$/i }));
    expect(screen.queryByRole('heading', { name: /results/i })).toBeNull();
  });

  it('saves the completed run to the repository and shows export + history', async () => {
    const user = userEvent.setup();
    const { repo } = renderView({ withHistory: true });
    await user.click(screen.getByRole('button', { name: /start benchmark/i }));
    await confirmPreFlight(user);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /^export$/i })).toBeInTheDocument();
    });
    const runs = await repo!.listRuns();
    expect(runs).toHaveLength(1);
    expect(runs[0]!.configCount).toBeGreaterThan(0);
    // History panel lists the run
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /past runs/i })).toBeInTheDocument();
    });
  });

  it('export panel triggers a JSON download blob', async () => {
    const user = userEvent.setup();
    const createSpy = vi.fn(() => 'blob:mock');
    const revokeSpy = vi.fn();
    // jsdom has no createObjectURL; assign stubs on the real URL class.
    Object.assign(URL, { createObjectURL: createSpy, revokeObjectURL: revokeSpy });
    try {
      renderView({ withHistory: true });
      await user.click(screen.getByRole('button', { name: /start benchmark/i }));
      await confirmPreFlight(user);
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /json bundle/i })).toBeInTheDocument();
      });
      await user.click(screen.getByRole('button', { name: /json bundle/i }));
      expect(createSpy).toHaveBeenCalled();
      expect(revokeSpy).toHaveBeenCalled();
    } finally {
      // @ts-expect-error — revert to jsdom default
      delete URL.createObjectURL;
      // @ts-expect-error — revert to jsdom default
      delete URL.revokeObjectURL;
    }
  });
});
