import { describe, expect, it } from 'vitest';

import type { GroupComparison } from '../../src/experiment/ExperimentController';
import { toConfigSummaryLatex, toGroupComparisonLatex } from '../../src/persistence/latexExport';
import { makeFakeSavedRun } from '../helpers/fakeRun';

describe('LaTeX export — config summary', () => {
  it('emits a well-formed threeparttable with booktabs rules', () => {
    const run = makeFakeSavedRun();
    const latex = toConfigSummaryLatex(run);
    expect(latex).toContain('\\begin{threeparttable}');
    expect(latex).toContain('\\end{threeparttable}');
    expect(latex).toContain('\\begin{tabular}');
    expect(latex).toContain('\\end{tabular}');
    expect(latex).toContain('\\toprule');
    expect(latex).toContain('\\midrule');
    expect(latex).toContain('\\bottomrule');
    expect(latex).toContain('\\caption{');
    expect(latex).toContain('\\label{tab:wasmvault-configs-');
    expect(latex).toContain('\\begin{tablenotes}');
  });

  it('uses siunitx S columns for milli-second-valued fields', () => {
    const run = makeFakeSavedRun();
    const latex = toConfigSummaryLatex(run);
    expect(latex).toMatch(/S\[table-format=\d+\.\d+\]/);
    expect(latex).toContain('\\si{\\milli\\second}');
  });

  it('emits an empty-row-friendly body for zero-config runs', () => {
    const run = makeFakeSavedRun();
    const empty = { ...run, configs: [] };
    const latex = toConfigSummaryLatex(empty);
    // Still renders the surrounding threeparttable scaffolding.
    expect(latex).toContain('\\begin{tabular}');
    expect(latex).toContain('\\bottomrule');
  });
});

describe('LaTeX export — group comparison', () => {
  const comparisons: readonly GroupComparison[] = [
    {
      category: 'sort',
      algorithm: 'quicksort',
      size: 1024,
      variant: 'random',
      jsConfigId: 'sort:quicksort:1024:random:js',
      wasmConfigId: 'sort:quicksort:1024:random:wasm',
      jsMedianMs: 1.234,
      wasmMedianMs: 0.567,
      medianRatio: 0.459,
      cliffsDelta: -0.85,
      cliffsDeltaMagnitude: 'large',
      mannWhitney: { u: 42, pValue: 0.0001, sameDistribution: false, n1: 30, n2: 30 },
      jsPeakHeapMedian: null,
      wasmPeakHeapMedian: null,
      wasmLinearMemoryMedian: null,
      peakHeapRatio: null,
      pValueAdjusted: 0.0003,
      power: 0.99,
    },
  ];

  it('labels a row "***" when adjusted p < 0.001 and stars are enabled', () => {
    const latex = toGroupComparisonLatex(comparisons, { significanceStars: true });
    expect(latex).toContain('$^{***}$');
  });

  it('emits checkmark instead of stars when stars are disabled', () => {
    const latex = toGroupComparisonLatex(comparisons, { significanceStars: false });
    expect(latex).not.toContain('$^{***}$');
    expect(latex).toContain('\\checkmark');
  });

  it('returns a commented-out stub when no comparisons are supplied', () => {
    const latex = toGroupComparisonLatex([]);
    expect(latex.trim().startsWith('%')).toBe(true);
  });

  it('references Cliff and Benjamini-Hochberg in the tablenotes', () => {
    const latex = toGroupComparisonLatex(comparisons);
    expect(latex).toContain("Cliff's $\\delta$");
    expect(latex).toContain('Benjamini-Hochberg');
    expect(latex).toContain('Noether');
  });
});
