/**
 * LaTeX table export (Phase 14.2).
 *
 * Emits `threeparttable` blocks with `booktabs` rules and `siunitx`
 * decimal-aligned columns, ready to paste straight into a thesis
 * chapter. Each table comes with a caption, a `\label` for
 * `\ref`-able citation, and tablenotes that document the columns'
 * methodological provenance.
 *
 * The caller is responsible for loading the packages:
 *
 * ```latex
 * \usepackage{booktabs}
 * \usepackage{siunitx}
 * \usepackage{threeparttable}
 * ```
 */

import type { GroupComparison } from '../experiment/ExperimentController';

import type { SavedRun, StoredConfigResult } from './schemas';

export interface LatexExportOptions {
  /** Append `*`, `**`, `***` to significant rows. Default true. */
  readonly significanceStars?: boolean;
}

export function toConfigSummaryLatex(run: SavedRun): string {
  const rows = [...run.configs].sort(compareConfig);
  const body = rows.map(configRow).join('\n');
  return [
    '\\begin{threeparttable}',
    `\\caption{Per-configuration compute summary. Medians, p95/p99 and bias-corrected accelerated (BCa) 95\\% bootstrap confidence intervals from ${run.configs[0]?.stats.compute.n ?? 30} measurement runs per configuration (escalated to 100 when median compute time is below 1\\,ms).}`,
    `\\label{tab:wasmvault-configs-${escapeLatex(run.run.id)}}`,
    '\\begin{tabular}{l l l l r S[table-format=2.4] S[table-format=2.4] S[table-format=2.4] l l l}',
    '  \\toprule',
    '  {Category} & {Algorithm} & {Engine} & {Variant} & {Size} & {Mean (\\si{\\milli\\second})} & {Median (\\si{\\milli\\second})} & {p95 (\\si{\\milli\\second})} & {CI95 (BCa)} & {Norm. $p$} & {Parity} \\\\',
    '  \\midrule',
    body,
    '  \\bottomrule',
    '\\end{tabular}',
    '\\begin{tablenotes}',
    '  \\small',
    '  \\item Medians and percentiles in milliseconds. CI95 is the BCa bootstrap interval on the median (Efron \\& Tibshirani 1993).',
    "  \\item ``Norm. $p$'' is the Shapiro-Wilk normality test $p$-value (Royston 1992); $p > 0.1$ is consistent with normal.",
    '  \\item Parity column reports the JS\\(\\leftrightarrow\\)Wasm output-equality check; see \\S{}Methodology \\S{}9.',
    '\\end{tablenotes}',
    '\\end{threeparttable}',
    '',
  ].join('\n');
}

export function toGroupComparisonLatex(
  comparisons: readonly GroupComparison[],
  options: LatexExportOptions = {},
): string {
  if (comparisons.length === 0) {
    return '% No matched JS/Wasm groups in this run.\n';
  }
  const stars = options.significanceStars ?? true;
  const sorted = [...comparisons].sort(compareGroup);
  const body = sorted.map((c) => groupRow(c, stars)).join('\n');
  return [
    '\\begin{threeparttable}',
    `\\caption{JS vs.\\ WebAssembly comparison per parity group. Effect sizes (Cliff's $\\delta$, Romano 2006), Mann-Whitney U with raw and Benjamini-Hochberg adjusted $p$-values (1995), and Noether (1987) non-parametric power at the observed effect.}`,
    '\\label{tab:wasmvault-groups}',
    '\\begin{tabular}{l l r l S[table-format=2.3] S[table-format=2.3] S[table-format=2.3] S[table-format=-1.3] l l S[table-format=1.4] S[table-format=1.4] S[table-format=1.3]}',
    '  \\toprule',
    '  {Category} & {Algorithm} & {Size} & {Variant} & {Med. JS} & {Med. Wasm} & {Ratio} & {$\\delta$} & {Magnitude} & {Sig.} & {$p$} & {$p_{\\mathrm{adj}}$} & {Power} \\\\',
    '  \\midrule',
    body,
    '  \\bottomrule',
    '\\end{tabular}',
    '\\begin{tablenotes}',
    '  \\small',
    "  \\item ``Ratio'' is the median ratio \\(\\mathrm{Wasm}/\\mathrm{JS}\\); values \\(<1\\) indicate Wasm is faster.",
    '  \\item $\\delta$ magnitude follows Romano et al.\\ 2006: $|\\delta| < 0.147$ negligible, $< 0.33$ small, $< 0.474$ medium, else large.',
    stars
      ? '  \\item Significance stars: $^{*}p<0.05$, $^{**}p<0.01$, $^{***}p<0.001$, all on the Benjamini-Hochberg-adjusted $p$-value.'
      : '  \\item Significance is reported by the Benjamini-Hochberg-adjusted $p$-value; reject $H_0$ at $p_{\\mathrm{adj}}<0.05$.',
    '  \\item Power computed at $\\alpha=0.05$ via Noether 1987 at observed $\\delta$.',
    '\\end{tablenotes}',
    '\\end{threeparttable}',
    '',
  ].join('\n');
}

/**
 * Memory comparison table (Phase 16). Dedicated LaTeX table sibling
 * to `toGroupComparisonLatex` — memory and compute are rendered
 * separately so neither table becomes too wide for a portrait page.
 * Cells that read "{--}" indicate the underlying sample was `null`
 * (typical on non-Chromium browsers for JS-heap figures, and on
 * every JS configuration for Wasm linear-memory figures).
 */
export function toMemoryComparisonLatex(comparisons: readonly GroupComparison[]): string {
  if (comparisons.length === 0) {
    return '% No matched JS/Wasm groups in this run.\n';
  }
  const sorted = [...comparisons].sort(compareGroup);
  const body = sorted.map(memoryRow).join('\n');
  return [
    '\\begin{threeparttable}',
    "\\caption{Median per-iteration memory consumption, JS vs.\\ WebAssembly, per parity group. JS heap values come from Chromium's \\texttt{performance.memory.usedJSHeapSize}; Wasm linear-memory values come from \\texttt{WebAssembly.Memory.buffer.byteLength} at the end of \\texttt{transferOut}. The two allocations are independent — a fair total-memory comparison on the Wasm side adds JS heap + Wasm linear.}",
    '\\label{tab:wasmvault-memory}',
    '\\begin{tabular}{l l r l S[table-format=9] S[table-format=9] S[table-format=9] S[table-format=2.3]}',
    '  \\toprule',
    '  {Category} & {Algorithm} & {Size} & {Variant} & {JS peak (B)} & {Wasm peak (B)} & {Wasm linear (B)} & {Heap ratio} \\\\',
    '  \\midrule',
    body,
    '  \\bottomrule',
    '\\end{tabular}',
    '\\begin{tablenotes}',
    '  \\small',
    "  \\item ``Heap ratio'' is \\(\\mathrm{Wasm\\ peak}/\\mathrm{JS\\ peak}\\); values \\(<1\\) indicate Wasm needs less JS-heap than JS does. Remember that Wasm additionally consumes ``Wasm linear'' bytes outside the JS heap.",
    "  \\item Cells rendered as ``--'' were recorded as \\texttt{null} on this host (non-Chromium browsers do not expose \\texttt{performance.memory}; JS-side configurations have no Wasm linear memory).",
    '\\end{tablenotes}',
    '\\end{threeparttable}',
    '',
  ].join('\n');
}

function memoryRow(g: GroupComparison): string {
  const jsPeak = g.jsPeakHeapMedian === null ? '{--}' : String(Math.round(g.jsPeakHeapMedian));
  const wasmPeak =
    g.wasmPeakHeapMedian === null ? '{--}' : String(Math.round(g.wasmPeakHeapMedian));
  const wasmLinear =
    g.wasmLinearMemoryMedian === null ? '{--}' : String(Math.round(g.wasmLinearMemoryMedian));
  const ratio = g.peakHeapRatio === null ? '{--}' : fixed(g.peakHeapRatio, 3);
  return `  ${escapeLatex(g.category)} & ${escapeLatex(g.algorithm)} & ${g.size} & ${escapeLatex(g.variant)} & ${jsPeak} & ${wasmPeak} & ${wasmLinear} & ${ratio} \\\\`;
}

function configRow(cfg: StoredConfigResult): string {
  const c = cfg.stats.compute;
  const normP =
    cfg.normality === null || Number.isNaN(cfg.normality.pValue)
      ? '{--}'
      : fixed(cfg.normality.pValue, 3);
  const ci = `{[${fixed(c.ci95[0], 3)}, ${fixed(c.ci95[1], 3)}]}`;
  return `  ${escapeLatex(cfg.config.category)} & ${escapeLatex(cfg.config.algorithm)} & ${escapeLatex(cfg.config.engine)} & ${escapeLatex(cfg.config.variant)} & ${cfg.config.size} & ${fixed(c.mean, 4)} & ${fixed(c.median, 4)} & ${fixed(c.p95, 4)} & ${ci} & {${normP}} & {${escapeLatex(cfg.parityStatus)}} \\\\`;
}

function groupRow(g: GroupComparison, stars: boolean): string {
  const sig = stars
    ? significanceStars(g.pValueAdjusted)
    : g.pValueAdjusted < 0.05
      ? '$\\checkmark$'
      : '';
  return `  ${escapeLatex(g.category)} & ${escapeLatex(g.algorithm)} & ${g.size} & ${escapeLatex(g.variant)} & ${fixed(g.jsMedianMs, 3)} & ${fixed(g.wasmMedianMs, 3)} & ${fixed(g.medianRatio, 3)} & ${fixed(g.cliffsDelta, 3)} & ${escapeLatex(g.cliffsDeltaMagnitude)} & {${sig}} & ${fixed(g.mannWhitney.pValue, 4)} & ${fixed(g.pValueAdjusted, 4)} & ${fixed(g.power, 3)} \\\\`;
}

function significanceStars(p: number): string {
  if (p < 0.001) return '$^{***}$';
  if (p < 0.01) return '$^{**}$';
  if (p < 0.05) return '$^{*}$';
  return '';
}

function fixed(value: number, digits: number): string {
  if (!Number.isFinite(value)) return '{--}';
  return value.toFixed(digits);
}

function compareConfig(a: StoredConfigResult, b: StoredConfigResult): number {
  return (
    a.config.category.localeCompare(b.config.category) ||
    a.config.algorithm.localeCompare(b.config.algorithm) ||
    a.config.size - b.config.size ||
    a.config.variant.localeCompare(b.config.variant) ||
    a.config.engine.localeCompare(b.config.engine)
  );
}

function compareGroup(a: GroupComparison, b: GroupComparison): number {
  return (
    a.category.localeCompare(b.category) ||
    a.algorithm.localeCompare(b.algorithm) ||
    a.size - b.size ||
    a.variant.localeCompare(b.variant)
  );
}

/**
 * LaTeX character escape — covers the subset that can appear in
 * config identifiers (snake_case, hyphens, digits). Full LaTeX
 * escaping is intentionally out of scope; callers must not feed
 * arbitrary UTF-8 into this function.
 */
function escapeLatex(value: string): string {
  return value.replace(/[\\{}_^#$%&~]/g, (match) => `\\${match}`);
}
