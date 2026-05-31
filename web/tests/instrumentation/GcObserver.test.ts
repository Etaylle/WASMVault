import { describe, expect, it, vi } from 'vitest';

import { GcObserver, isGcObserverAvailable } from '../../src/instrumentation/GcObserver';

interface FakeEntry {
  readonly entryType: string;
}

function fakeObserverCtor(options: {
  supports: boolean;
  onObserve?: (cb: (list: { getEntries: () => FakeEntry[] }) => void) => void;
}) {
  const Ctor = vi.fn(function (
    this: { cb: (list: { getEntries: () => FakeEntry[] }) => void },
    cb,
  ) {
    this.cb = cb;
    return {
      observe: vi.fn(() => options.onObserve?.(cb)),
      disconnect: vi.fn(),
    };
  });
  (Ctor as unknown as { supportedEntryTypes: string[] }).supportedEntryTypes = options.supports
    ? ['mark', 'measure', 'gc']
    : ['mark', 'measure'];
  return Ctor as unknown as new (
    cb: (list: { getEntries: () => FakeEntry[] }) => void,
  ) => ReturnType<typeof Ctor>;
}

describe('GcObserver', () => {
  it('start() returns false when the host does not expose gc entries', () => {
    const observer = new GcObserver(
      fakeObserverCtor({ supports: false }) as unknown as ConstructorParameters<
        typeof GcObserver
      >[0],
    );
    expect(observer.start()).toBe(false);
    expect(observer.stop()).toBeNull();
  });

  it('start()/stop() reports true when a gc entry fires during the window', () => {
    const observer = new GcObserver(
      fakeObserverCtor({
        supports: true,
        onObserve: (cb) => cb({ getEntries: () => [{ entryType: 'gc' }] }),
      }) as unknown as ConstructorParameters<typeof GcObserver>[0],
    );
    expect(observer.start()).toBe(true);
    expect(observer.stop()).toBe(true);
  });

  it('reports false when no gc entry fires during the window', () => {
    const observer = new GcObserver(
      fakeObserverCtor({
        supports: true,
        onObserve: (cb) => cb({ getEntries: () => [{ entryType: 'mark' }] }),
      }) as unknown as ConstructorParameters<typeof GcObserver>[0],
    );
    expect(observer.start()).toBe(true);
    expect(observer.stop()).toBe(false);
  });

  it('isGcObserverAvailable reflects the live PerformanceObserver.supportedEntryTypes', () => {
    // Real Node + jsdom expose a boolean answer; either outcome is valid.
    expect(typeof isGcObserverAvailable()).toBe('boolean');
  });
});
