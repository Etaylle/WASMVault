import type { GroupComparison } from '../../experiment/ExperimentController';
import {
  interpretAdjustedP,
  interpretCliffsDelta,
  interpretMedianRatio,
  interpretPower,
} from '../../lib/interpretations';

export interface GroupComparisonTableProps {
  readonly comparisons: readonly GroupComparison[];
}

/**
 * Per-parity-group JS-vs-Wasm comparison (Phase 12). One row per
 * `(category, algorithm, size, variant)` tuple with matched JS + Wasm
 * configs. Shows median ratio, Cliff's δ with magnitude band,
 * Mann-Whitney U, raw + BH-adjusted p-values, and Noether power.
 *
 * Rows are highlighted green / red based on the adjusted p-value at
 * α = 0.05 — green means the JS and Wasm distributions differ
 * statistically *after* multiple-comparison correction.
 */
export function GroupComparisonTable({ comparisons }: GroupComparisonTableProps) {
  if (comparisons.length === 0) return null;
  return (
    <div className="group-comparison-table">
      <h3>JS vs. Wasm — per-group comparison</h3>
      <p className="group-comparison-help">
        <strong>δ</strong>: Cliff's delta (|δ| &lt; 0.147 negligible · &lt; 0.33 small · &lt; 0.474
        medium · else large). <strong>p&nbsp;adj</strong>: Benjamini-Hochberg-adjusted Mann-Whitney
        U at α = 0.05. <strong>power</strong>: Noether non-parametric power at the observed effect.
      </p>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Category</th>
              <th scope="col">Algorithm</th>
              <th scope="col">Size</th>
              <th scope="col">Variant</th>
              <th scope="col">Median JS (ms)</th>
              <th scope="col">Median Wasm (ms)</th>
              <th scope="col">Ratio</th>
              <th scope="col">δ</th>
              <th scope="col">Magnitude</th>
              <th scope="col">U</th>
              <th scope="col">p raw</th>
              <th scope="col">p adj</th>
              <th scope="col">Power</th>
            </tr>
          </thead>
          <tbody>
            {comparisons.map((c) => {
              const significant = c.pValueAdjusted < 0.05;
              const lowPower = c.power < 0.8 && significant;
              return (
                <tr
                  key={`${c.jsConfigId}|${c.wasmConfigId}`}
                  className={[
                    'group-row',
                    significant ? 'group-row--significant' : 'group-row--insignificant',
                    lowPower ? 'group-row--low-power' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  title={
                    lowPower
                      ? 'Significant at α=0.05 but power < 0.8 — treat with caution.'
                      : undefined
                  }
                >
                  <td>{c.category}</td>
                  <td>{c.algorithm}</td>
                  <td>{c.size}</td>
                  <td>{c.variant}</td>
                  <td>{c.jsMedianMs.toFixed(3)}</td>
                  <td>{c.wasmMedianMs.toFixed(3)}</td>
                  <td title={interpretMedianRatio(c.medianRatio)}>{c.medianRatio.toFixed(3)}</td>
                  <td title={interpretCliffsDelta(c.cliffsDelta)}>{c.cliffsDelta.toFixed(3)}</td>
                  <td>{c.cliffsDeltaMagnitude}</td>
                  <td>{c.mannWhitney.u}</td>
                  <td>{c.mannWhitney.pValue.toFixed(4)}</td>
                  <td title={interpretAdjustedP(c.mannWhitney.pValue, c.pValueAdjusted)}>
                    {c.pValueAdjusted.toFixed(4)}
                  </td>
                  <td title={interpretPower(c.power)}>{c.power.toFixed(3)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
