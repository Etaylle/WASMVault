/**
 * Garbage-collection observability (Phase 10.5).
 *
 * Uses `PerformanceObserver` to watch for `gc` entries during a
 * measured iteration. Chrome exposes `gc` entries only when the user
 * launches with `--enable-experimental-web-platform-features`; every
 * other host returns `null` from {@link start}, and the per-iteration
 * `gcDuring` field propagates as `null` so downstream analysis can
 * distinguish "GC did not happen" from "GC observability unavailable".
 *
 * This module does not user-gate or attempt to enable the flag — it
 * simply reports whatever the browser advertises through
 * `PerformanceObserver.supportedEntryTypes`.
 */

interface BareEntry {
  readonly entryType: string;
}

interface BareEntryList {
  getEntries(): readonly BareEntry[];
}

interface BareObserverCtor {
  readonly supportedEntryTypes?: readonly string[];
  new (cb: (list: BareEntryList) => void): BareObserverInstance;
}

interface BareObserverInstance {
  observe(options: { entryTypes: readonly string[] }): void;
  disconnect(): void;
}

export function isGcObserverAvailable(): boolean {
  const Observer = (globalThis as { PerformanceObserver?: BareObserverCtor }).PerformanceObserver;
  return (
    Array.isArray(Observer?.supportedEntryTypes) && Observer.supportedEntryTypes.includes('gc')
  );
}

export class GcObserver {
  private observer: BareObserverInstance | null = null;
  private observedAny = false;

  constructor(
    private readonly ObserverCtor: BareObserverCtor | null = (
      globalThis as { PerformanceObserver?: BareObserverCtor }
    ).PerformanceObserver ?? null,
  ) {}

  /**
   * Begins observing GC entries. Returns `true` if the observer was
   * attached, `false` if the host does not expose `gc` entries.
   */
  start(): boolean {
    if (!this.ObserverCtor || !this.ObserverCtor.supportedEntryTypes?.includes('gc')) {
      return false;
    }
    this.observedAny = false;
    this.observer = new this.ObserverCtor((list) => {
      for (const entry of list.getEntries()) {
        if (entry.entryType === 'gc') {
          this.observedAny = true;
          return;
        }
      }
    });
    this.observer.observe({ entryTypes: ['gc'] });
    return true;
  }

  /**
   * Stops the observer and returns whether any GC entry was recorded
   * during the window. Returns `null` if the observer was never
   * successfully started.
   */
  stop(): boolean | null {
    if (!this.observer) return null;
    this.observer.disconnect();
    this.observer = null;
    return this.observedAny;
  }
}
