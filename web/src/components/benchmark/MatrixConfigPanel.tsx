import { useState } from 'react';

import { useBenchmark } from '../../context/BenchmarkContext';
import type { PresetName } from '../../experiment/matrixPresets';
import type { PreFlightReport } from '../../experiment/preFlight';
import type { Category, EngineKind } from '../../experiment/TestMatrix';
import { COI_WARNING_BODY, COI_WARNING_TITLE, isCrossOriginIsolated } from '../../instrumentation';

import { PreFlightChecklistModal } from './PreFlightChecklistModal';

const CATEGORIES: readonly Category[] = ['image', 'sort', 'hash', 'numerical'];
const ENGINES: readonly EngineKind[] = ['js', 'wasm'];

export function MatrixConfigPanel() {
  const {
    presets,
    preset,
    setPreset,
    categories,
    toggleCategory,
    engines,
    toggleEngine,
    upcomingConfigs,
    state,
    startRun,
    activeCampaign,
  } = useBenchmark();
  const [preflightOpen, setPreflightOpen] = useState(false);
  const coiOk = isCrossOriginIsolated();
  const campaignActive = activeCampaign !== null;
  const canStart =
    coiOk && state !== 'running' && upcomingConfigs.length > 0 && !campaignActive;
  const disableInputs = state === 'running' || campaignActive;

  const handleConfirmed = (report: PreFlightReport): void => {
    setPreflightOpen(false);
    void startRun(report);
  };

  return (
    <section className="matrix-config">
      <h2>Benchmark configuration</h2>
      {!coiOk && (
        <div className="coi-warning" role="alert">
          <strong>{COI_WARNING_TITLE}</strong>
          <p>{COI_WARNING_BODY}</p>
        </div>
      )}
      {coiOk && (
        <p className="coi-ok" role="status">
          <span aria-hidden="true">✓</span> Cross-origin isolated — high-resolution timer enabled
        </p>
      )}
      <label className="preset-select">
        Preset:{' '}
        <select
          value={preset}
          onChange={(e) => setPreset(e.target.value as PresetName)}
          disabled={disableInputs}
        >
          {Object.values(presets).map((p) => (
            <option key={p.name} value={p.name}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      <p className="preset-description">{presets[preset].description}</p>

      <fieldset>
        <legend>Categories</legend>
        {CATEGORIES.map((c) => (
          <label key={c}>
            <input
              type="checkbox"
              checked={categories.includes(c)}
              onChange={() => toggleCategory(c)}
              disabled={disableInputs}
            />{' '}
            {c}
          </label>
        ))}
      </fieldset>

      <fieldset>
        <legend>Engines</legend>
        {ENGINES.map((e) => (
          <label key={e}>
            <input
              type="checkbox"
              checked={engines.includes(e)}
              onChange={() => toggleEngine(e)}
              disabled={disableInputs}
            />{' '}
            {e === 'js' ? 'JavaScript' : 'WebAssembly'}
          </label>
        ))}
      </fieldset>

      <p className="config-summary">
        <strong>{upcomingConfigs.length}</strong> configs will run
        {upcomingConfigs.length === 0 && (
          <span className="hint"> — select at least one category and engine</span>
        )}
      </p>

      <button
        type="button"
        className="btn btn--primary btn--lg"
        disabled={!canStart}
        onClick={() => setPreflightOpen(true)}
      >
        Start benchmark
      </button>
      <PreFlightChecklistModal
        open={preflightOpen}
        onConfirm={handleConfirmed}
        onCancel={() => setPreflightOpen(false)}
      />
    </section>
  );
}
