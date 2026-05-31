import { useState } from 'react';

import { useBenchmark } from '../../context/BenchmarkContext';
import { DEFAULT_ADAPTIVE_RULES, type CampaignDefinition } from '../../experiment/campaigns';
import type { PresetName } from '../../experiment/matrixPresets';
import type { PreFlightReport } from '../../experiment/preFlight';

import { PreFlightChecklistModal } from './PreFlightChecklistModal';

const ALL_PRESETS: readonly PresetName[] = ['quick', 'medium', 'full'];

/**
 * Campaign controls (Phase 14.4).
 *
 * Shows the list of past / incomplete campaigns with resume / delete,
 * and a builder for a new campaign (preset picker + label). Live
 * progress is rendered by `RunProgressPanel` so the campaign panel
 * stays focused on management. Delegates orchestration to
 * `BenchmarkContext`.
 */
export function CampaignPanel() {
  const {
    campaigns,
    activeCampaign,
    startCampaign,
    resumeCampaign,
    deleteCampaign,
    presets,
    categories,
    engines,
    masterSeed,
  } = useBenchmark();

  const [label, setLabel] = useState('Full campaign');
  const [selected, setSelected] = useState<readonly PresetName[]>(ALL_PRESETS);
  const [pendingPreFlight, setPendingPreFlight] = useState(false);

  const toggleSelected = (name: PresetName): void => {
    setSelected((prev) => (prev.includes(name) ? prev.filter((p) => p !== name) : [...prev, name]));
  };

  const handleConfirmed = (report: PreFlightReport): void => {
    setPendingPreFlight(false);
    const definition: CampaignDefinition = {
      presets: selected,
      masterSeed,
      categories,
      engines,
      preFlight: report,
      adaptiveStopping: DEFAULT_ADAPTIVE_RULES,
      presetCooldownSeconds: 5,
    };
    void startCampaign(definition, label.trim() || 'Untitled campaign');
  };

  const running = Boolean(activeCampaign);
  const incomplete = campaigns.filter((c) => c.status === 'running' && c.id !== activeCampaign?.id);

  return (
    <section className="campaign-panel">
      <h2>Campaigns</h2>

      {incomplete.length > 0 && (
        <div className="campaign-resume">
          <h3>Resume an interrupted campaign</h3>
          <ul>
            {incomplete.map((c) => (
              <li key={c.id}>
                <strong>{c.label}</strong>{' '}
                <small>
                  {c.progress.nextPresetIndex} / {c.definition.presets.length} presets done
                </small>{' '}
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => void resumeCampaign(c.id)}
                  disabled={running}
                >
                  Resume
                </button>{' '}
                <button
                  type="button"
                  className="btn btn--danger btn--sm"
                  onClick={() => void deleteCampaign(c.id)}
                  disabled={running}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {running && activeCampaign && (
        <p className="campaign-progress-hint" aria-live="polite">
          Campaign <strong>{activeCampaign.label}</strong> is running — see the live progress panel
          below.
        </p>
      )}

      {!running && (
        <form
          className="campaign-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (selected.length === 0) return;
            setPendingPreFlight(true);
          }}
        >
          <h3>New campaign</h3>
          <label>
            Label:{' '}
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={120}
            />
          </label>
          <fieldset>
            <legend>Presets to queue</legend>
            {ALL_PRESETS.map((name) => (
              <label key={name}>
                <input
                  type="checkbox"
                  checked={selected.includes(name)}
                  onChange={() => toggleSelected(name)}
                />{' '}
                {presets[name].label}
              </label>
            ))}
          </fieldset>
          <button
            type="submit"
            className="btn btn--primary btn--lg"
            disabled={selected.length === 0}
          >
            Start campaign
          </button>
        </form>
      )}

      <h3>Past campaigns ({campaigns.length})</h3>
      <ul className="campaign-list">
        {campaigns.map((c) => (
          <li key={c.id}>
            <strong>{c.label}</strong>{' '}
            <small>
              · {c.definition.presets.length} presets · {c.progress.completedRunIds.length} saved
              runs · {c.status}
            </small>
          </li>
        ))}
      </ul>

      <PreFlightChecklistModal
        open={pendingPreFlight}
        onConfirm={handleConfirmed}
        onCancel={() => setPendingPreFlight(false)}
      />
    </section>
  );
}

