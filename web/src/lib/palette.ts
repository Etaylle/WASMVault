/**
 * Colorblind-safe palette + grayscale-distinguishable dash patterns
 * (Phase 14.1). Applied uniformly across every chart in the benchmark
 * dashboard so the exported figures are:
 *
 *   - accessible to readers with red-green colour vision deficiency,
 *   - distinguishable when a reviewer prints the thesis in black & white,
 *   - stylistically consistent regardless of whether Recharts would
 *     otherwise default to its multi-hue palette.
 *
 * The palette is the Okabe-Ito set (Okabe & Ito 2002), which is the de
 * facto standard for accessible scientific figures. The dash patterns
 * are solid / dashed / dotted / dash-dot — each pair of adjacent series
 * uses adjacent patterns so the lines stay visually separate even in
 * B/W.
 */

export const OKABE_ITO = {
  black: '#000000',
  orange: '#e69f00',
  skyBlue: '#56b4e9',
  bluishGreen: '#009e73',
  yellow: '#f0e442',
  blue: '#0072b2',
  vermillion: '#d55e00',
  reddishPurple: '#cc79a7',
} as const;

/** Two-series palette for JS vs Wasm comparisons. */
export const ENGINE_PALETTE = {
  js: OKABE_ITO.vermillion,
  wasm: OKABE_ITO.bluishGreen,
} as const;

export const ENGINE_DASH = {
  js: '0', // solid
  wasm: '6 3', // dashed
} as const;

/** Ordered cycle for when more than two series share a chart. */
export const SERIES_PALETTE: readonly string[] = [
  OKABE_ITO.vermillion,
  OKABE_ITO.bluishGreen,
  OKABE_ITO.blue,
  OKABE_ITO.orange,
  OKABE_ITO.reddishPurple,
  OKABE_ITO.skyBlue,
  OKABE_ITO.yellow,
];

export const SERIES_DASH: readonly string[] = [
  '0', // solid
  '6 3', // dashed
  '2 3', // dotted
  '6 3 2 3', // dash-dot
  '10 3', // long dash
  '2 3 2 3 6 3', // dot-dot-dash
  '4 1', // short dashed
];

export function seriesColor(index: number): string {
  return SERIES_PALETTE[index % SERIES_PALETTE.length]!;
}

export function seriesDash(index: number): string {
  return SERIES_DASH[index % SERIES_DASH.length]!;
}
