/**
 * Naturalistic telemetry types (Phase 13).
 *
 * Deliberately distinct from every benchmark type — a `TelemetryEntry`
 * is **not** a `ConfigResult`, `SavedRun`, or anything else the
 * benchmark dashboard understands. Charts and tables that render
 * controlled measurement data refuse telemetry by type, so the two
 * data modalities cannot accidentally end up in the same artifact.
 *
 * Data minimization:
 *   - no filename, no mime type, no bytes
 *   - no user identity, no free-text user input
 *   - only action type, engine, input size, duration, and coarse
 *     timing metadata
 *
 * The researcher is the sole data subject; even so, we keep the
 * surface narrow enough that the telemetry log is not embarrassing
 * if the researcher's browser profile leaks.
 */

import type { EngineKind } from '../experiment/TestMatrix';

export const TELEMETRY_SCHEMA_VERSION = 1 as const;

/**
 * Actions the FileManager instruments. `upload` measures the
 * hash-on-upload path; `filter` measures the image engine; `sort`
 * measures the list-sort action the user triggers via the sort
 * controls. UI operations (render, decode) are deliberately NOT
 * instrumented — they conflate engine time with browser behaviour.
 */
export type TelemetryAction = 'upload' | 'filter' | 'sort';

export interface TelemetryEntry {
  /** UUID, generated at record time. */
  readonly id: string;
  /** Session this entry belongs to — groups entries recorded between toggle-on and page reload. */
  readonly sessionId: string;
  /** Epoch milliseconds. */
  readonly timestamp: number;
  readonly action: TelemetryAction;
  /**
   * Algorithm slug when the action invokes one (`grayscale`,
   * `gaussianBlur`, `otsuThreshold`, `quicksort`, `mergesort`,
   * `radixsort`, `sha256`, `sha512`, `blake3`). `upload` entries use
   * `sha256` implicitly since hashing is the upload's compute step.
   */
  readonly algorithm: string;
  readonly engine: EngineKind;
  /**
   * For images: pixel count (width × height). For hashing: byte
   * count. For sort: element count. We deliberately normalise to
   * "work units" so the CSV is uniform, and we never store anything
   * that would let a reader recover the original input.
   */
  readonly inputSize: number;
  /** Wall-clock duration in milliseconds. */
  readonly durationMs: number;
}

/**
 * A session gathers every telemetry entry recorded between
 * toggling-on and the next page reload or toggle-off. We attach the
 * environment fingerprint once at session start so the researcher can
 * attribute naturalistic measurements to hardware without recording
 * it per entry.
 */
export interface TelemetrySession {
  readonly id: string;
  readonly startedAt: number;
  readonly endedAt: number | null;
  readonly environmentId: string;
}

export interface TelemetryConsent {
  readonly grantedAt: number;
  /** Text of the consent as presented — lets us evolve the wording while keeping an audit trail. */
  readonly consentVersion: 1;
}
