import type { GroupComparison } from '../../experiment/ExperimentController';
import { formatMemoryBytes } from '../../lib/formatBytes';

export interface MemoryComparisonTableProps {
  readonly comparisons: readonly GroupComparison[];
}

/**
 * JS-vs-Wasm memory comparison per parity group (Phase 16). A
 * sibling of `GroupComparisonTable` — we render memory separately
 * from compute so the thesis can discuss each dimension without the
 * reader mentally juggling bytes and milliseconds in the same row.
 *
 * Columns:
 *   - Median peak JS heap for each engine (bytes) — `null` on
 *     non-Chromium hosts where `performance.memory` is unavailable.
 *   - Median total Wasm linear memory for the Wasm leg — separate
 *     from the JS heap, allocated outside it.
 *   - `wasm peak heap ÷ js peak heap` as a scalar ratio.
 *
 * When every row's heap values are `null` (typical on Firefox /
 * Safari), the component renders a dismissal banner rather than an
 * empty table.
 */
export function MemoryComparisonTable({ comparisons }: MemoryComparisonTableProps) {
  if (comparisons.length === 0) return null;
  const anyHeap = comparisons.some(
    (c) => c.jsPeakHeapMedian !== null || c.wasmPeakHeapMedian !== null,
  );
  const anyWasmLinear = comparisons.some((c) => c.wasmLinearMemoryMedian !== null);
  if (!anyHeap && !anyWasmLinear) {
    return (
      <section className="memory-comparison-table">
        <h3>JS vs. Wasm — memory comparison</h3>
        <p className="memory-unavailable">
          Memory metrics were not captured for any group in this run. Chromium-family browsers
          expose <code>performance.memory</code> for the JS-heap figures; Firefox and Safari return{' '}
          <code>null</code>. The Wasm linear-memory figures require the Wasm probe to be wired
          (default: enabled for every Wasm configuration).
        </p>
      </section>
    );
  }
  return (
    <section className="memory-comparison-table">
      <h3>JS vs. Wasm — memory comparison</h3>
      <p className="memory-help">
        <strong>JS heap</strong>: median per-iteration peak of{' '}
        <code>performance.memory.usedJSHeapSize</code>.<strong> Wasm linear</strong>: median total
        size of the Wasm module's linear memory at the end of <code>transferOut</code>. The two live
        in separate allocations; a fair memory comparison adds JS heap + Wasm linear on the Wasm
        side.
      </p>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Category</th>
              <th scope="col">Algorithm</th>
              <th scope="col">Size</th>
              <th scope="col">Variant</th>
              <th scope="col">JS peak heap (bytes)</th>
              <th scope="col">Wasm peak heap (bytes)</th>
              <th scope="col">Wasm linear mem (bytes)</th>
              <th scope="col">Peak heap ratio</th>
            </tr>
          </thead>
          <tbody>
            {comparisons.map((c) => (
              <tr key={`${c.jsConfigId}|${c.wasmConfigId}`}>
                <td>{c.category}</td>
                <td>{c.algorithm}</td>
                <td>{c.size}</td>
                <td>{c.variant}</td>
                <td>{formatMemoryBytes(c.jsPeakHeapMedian)}</td>
                <td>{formatMemoryBytes(c.wasmPeakHeapMedian)}</td>
                <td>{formatMemoryBytes(c.wasmLinearMemoryMedian)}</td>
                <td>{c.peakHeapRatio === null ? '—' : c.peakHeapRatio.toFixed(3)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
