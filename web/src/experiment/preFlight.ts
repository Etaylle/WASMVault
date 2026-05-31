/**
 * Pre-flight checklist types (Phase 14.5). The checklist itself lives
 * in `components/benchmark/PreFlightChecklistModal`; this module
 * carries the type contract shared with the persistence layer so the
 * report can ride on every `SavedRun`.
 */

export interface PreFlightItemResult {
  readonly id: string;
  readonly label: string;
  readonly confirmed: boolean;
  /** Was the item probed programmatically (true) or confirmed by the user (false)? */
  readonly automatic: boolean;
  /** Optional free-text annotation — e.g., battery percentage at confirm time. */
  readonly note?: string;
}

export interface PreFlightReport {
  readonly passedAt: number;
  readonly items: readonly PreFlightItemResult[];
}
