import { afterEach, describe, expect, it } from 'vitest';

import {
  COI_WARNING_BODY,
  COI_WARNING_TITLE,
  isCrossOriginIsolated,
} from '../../src/instrumentation/coi';

const globals = globalThis as { crossOriginIsolated?: boolean };

describe('isCrossOriginIsolated', () => {
  const original = globals.crossOriginIsolated;

  afterEach(() => {
    if (original === undefined) {
      delete globals.crossOriginIsolated;
    } else {
      globals.crossOriginIsolated = original;
    }
  });

  it('returns true when the global is true', () => {
    globals.crossOriginIsolated = true;
    expect(isCrossOriginIsolated()).toBe(true);
  });

  it('returns false when the global is false', () => {
    globals.crossOriginIsolated = false;
    expect(isCrossOriginIsolated()).toBe(false);
  });

  it('returns false when the global is missing (jsdom default)', () => {
    delete globals.crossOriginIsolated;
    expect(isCrossOriginIsolated()).toBe(false);
  });

  it('exposes human-readable title and body for the UI gate', () => {
    expect(COI_WARNING_TITLE.length).toBeGreaterThan(0);
    expect(COI_WARNING_BODY).toMatch(/Cross-Origin/);
    expect(COI_WARNING_BODY).toMatch(/100 µs/);
  });
});
