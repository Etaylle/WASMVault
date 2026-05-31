import { useEffect, useState } from 'react';

import type { PreFlightReport } from '../../experiment/preFlight';
import { Modal } from '../Modal';

export interface PreFlightChecklistModalProps {
  readonly open: boolean;
  readonly onConfirm: (report: PreFlightReport) => void;
  readonly onCancel: () => void;
}

interface Item {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  readonly auto: boolean;
  checked: boolean;
  note?: string;
}

type NavigatorWithBattery = Navigator & {
  getBattery?: () => Promise<{ readonly charging: boolean; readonly level: number }>;
};

/**
 * Pre-flight checklist (Phase 14.5). Enforced before every controlled
 * benchmark run — the brief explicitly mandates "checklist required"
 * so there is no bypass. Items the browser can probe (battery state
 * in particular) are pre-filled with the observed value; human-only
 * items start unchecked.
 *
 * The user's responses are attached to the run manifest via
 * `PreFlightReport` so the thesis appendix can cite exactly which
 * hygiene items were confirmed for each measurement campaign.
 */
export function PreFlightChecklistModal({
  open,
  onConfirm,
  onCancel,
}: PreFlightChecklistModalProps) {
  const [items, setItems] = useState<Item[]>(() => defaultItems());

  useEffect(() => {
    if (!open) return;
    setItems(defaultItems());
    void probeBattery().then((note) => {
      if (!note) return;
      setItems((prev) =>
        prev.map((item) =>
          item.id === 'battery' ? { ...item, note, checked: !note.includes('battery') } : item,
        ),
      );
    });
  }, [open]);

  if (!open) return null;

  const allConfirmed = items.every((item) => item.checked);
  const toggle = (id: string): void => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, checked: !item.checked } : item)),
    );
  };
  const confirm = (): void => {
    if (!allConfirmed) return;
    onConfirm({
      passedAt: Date.now(),
      items: items.map((item) => ({
        id: item.id,
        label: item.label,
        confirmed: item.checked,
        automatic: item.auto,
        ...(item.note !== undefined ? { note: item.note } : {}),
      })),
    });
  };

  return (
    <Modal
      open={open}
      onClose={onCancel}
      title="Pre-flight checklist"
      dismissOnOverlay={false}
      actions={
        <>
          <button type="button" className="btn btn--secondary" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn--primary btn--lg"
            onClick={confirm}
            disabled={!allConfirmed}
          >
            Confirm &amp; start
          </button>
        </>
      }
    >
      <p>
        Every item below must be confirmed before the benchmark can start. The thesis appendix cites
        this checklist for each run — uncheck nothing.
      </p>
      <ul className="preflight-items">
        {items.map((item) => (
          <li key={item.id}>
            <label>
              <input type="checkbox" checked={item.checked} onChange={() => toggle(item.id)} />{' '}
              <strong>{item.label}</strong>
              {item.note && <span className="preflight-note"> — {item.note}</span>}
            </label>
            <p className="preflight-detail">{item.detail}</p>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

function defaultItems(): Item[] {
  return [
    {
      id: 'devtools',
      label: 'DevTools closed',
      detail:
        'Open DevTools add 10-40 % overhead to every JS call and bias timings toward slower runs. Close the panel before proceeding.',
      auto: false,
      checked: false,
    },
    {
      id: 'tabs',
      label: 'Other tabs closed',
      detail:
        'Background tabs compete for CPU and memory; close everything except this app (and your clock / notes if you need them).',
      auto: false,
      checked: false,
    },
    {
      id: 'battery',
      label: 'System on AC power',
      detail:
        'Battery-saver modes scale the CPU down unpredictably. Plug in before running a campaign. If you must run on battery, note it in your thesis.',
      auto: true,
      checked: false,
    },
    {
      id: 'network',
      label: 'Network throttling off',
      detail:
        'Throttled connections in DevTools or the OS will stall the worker bootstrap; verify the DevTools throttling dropdown reads "No throttling" / "Online".',
      auto: false,
      checked: false,
    },
    {
      id: 'notifications',
      label: 'Notifications / Do-not-disturb on',
      detail:
        'Incoming notifications can wake background threads and contaminate timings. Enable Focus / Do-not-disturb for the duration of the run.',
      auto: false,
      checked: false,
    },
    {
      id: 'cooldown',
      label: 'CPU cool',
      detail:
        'Give the machine a minute of idle before a long campaign — thermal throttling starts invisible. The Phase 10 thermal-drift probe will annotate any late-run slowdown regardless.',
      auto: false,
      checked: false,
    },
  ];
}

async function probeBattery(): Promise<string | undefined> {
  const nav = navigator as NavigatorWithBattery;
  if (!nav.getBattery)
    return 'battery status unavailable (browser does not expose navigator.getBattery)';
  try {
    const battery = await nav.getBattery();
    if (battery.charging) {
      return `charging at ${Math.round(battery.level * 100)} %`;
    }
    return `on battery at ${Math.round(battery.level * 100)} %`;
  } catch {
    return 'battery status unavailable (probe failed)';
  }
}
