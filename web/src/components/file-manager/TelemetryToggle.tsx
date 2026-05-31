import { useState } from 'react';

import { useTelemetry } from '../../context/TelemetryContext';
import { Modal } from '../Modal';

/**
 * Opt-in telemetry toggle (Phase 13). Shown in the file-manager
 * header. First activation opens a full consent dialog that spells
 * out exactly what is recorded, what is not, the retention policy,
 * and the intended research use. Subsequent toggles do not
 * re-prompt — the user remains free to revoke & clear at any time.
 */
export function TelemetryToggle() {
  const { status, grantConsent, disableForSession, enable, revokeAndClear } = useTelemetry();
  const [consentOpen, setConsentOpen] = useState(false);

  const handleToggle = (): void => {
    if (!status.consentGranted) {
      setConsentOpen(true);
      return;
    }
    if (status.enabled) void disableForSession();
    else void enable();
  };

  return (
    <div className="telemetry-toggle">
      <label>
        <input
          type="checkbox"
          role="switch"
          checked={status.enabled}
          onChange={handleToggle}
          aria-label="Observation mode"
        />{' '}
        Observation mode
      </label>
      {status.consentGranted && (
        <button type="button" className="telemetry-revoke" onClick={() => void revokeAndClear()}>
          Revoke & delete
        </button>
      )}
      <Modal
        open={consentOpen}
        onClose={() => setConsentOpen(false)}
        title="Enable observation mode?"
        actions={
          <>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => setConsentOpen(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn--primary btn--lg"
              onClick={() => {
                setConsentOpen(false);
                void grantConsent();
              }}
            >
              I consent — enable
            </button>
          </>
        }
      >
        <p>
          Observation mode records each real file-manager action you take — upload, filter, sort —
          and timestamps the duration, so the thesis can cross-check controlled benchmarks against
          naturalistic usage.
        </p>
        <h3>What gets recorded</h3>
        <ul>
          <li>Action type (upload / filter / sort)</li>
          <li>
            Algorithm used (e.g. <code>sha256</code>, <code>grayscale</code>)
          </li>
          <li>Engine (JS or Wasm)</li>
          <li>Input size in bytes / pixels / elements</li>
          <li>Wall-clock duration</li>
          <li>Browser / OS / CPU fingerprint (once per session)</li>
        </ul>
        <h3>What is never recorded</h3>
        <ul>
          <li>File names, mime types, or contents</li>
          <li>Your identity, account, or IP address</li>
          <li>Anything typed into the app</li>
        </ul>
        <h3>Storage &amp; retention</h3>
        <p>
          Data lives in a separate IndexedDB database (<code>wasmvault-telemetry</code>) and never
          leaves your browser. You can revoke consent and wipe every recorded entry at any time with
          the "Revoke &amp; delete" button. Clearing browser data deletes it too.
        </p>
        <h3>Methodological note</h3>
        <p>
          Naturalistic data is <strong>not</strong> a replacement for controlled benchmarks. It is
          used only as a triangulation / plausibility check in the thesis.
        </p>
      </Modal>
    </div>
  );
}
