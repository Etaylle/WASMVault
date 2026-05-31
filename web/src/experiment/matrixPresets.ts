import type { Category, EngineKind, Iterations, MatrixEntry, MatrixParams } from './TestMatrix';

/**
 * Named preset levels. Each preset fills a `MatrixParams` with a curated set
 * of algorithms, sizes, and variants; the UI applies category / engine
 * filters on top.
 */
export type PresetName = 'quick' | 'medium' | 'full';

/**
 * The declarative shape of one preset. Three instances (`quick`, `medium`,
 * `full`) live in `PRESETS`; user code should prefer `presetMatrix(...)` as
 * the entry point rather than reading entries directly.
 */
export interface PresetBlueprint {
  readonly name: PresetName;
  readonly label: string;
  readonly description: string;
  readonly iterations: Iterations;
  readonly cooldownMs: number;
  readonly entries: readonly MatrixEntry[];
}

const IMAGE_ALGORITHMS: readonly string[] = ['grayscale', 'gaussianBlur', 'otsuThreshold'];
const SORT_ALGORITHMS: readonly string[] = ['quicksort', 'mergesort', 'radixsort'];
const HASH_ALGORITHMS: readonly string[] = ['sha256', 'sha512', 'blake3'];
const NUMERICAL_ALGORITHMS: readonly string[] = ['matrixMultiply'];

const IMAGE_VARIANTS: readonly string[] = ['random_noise', 'solid_color', 'gradient'];
const HASH_VARIANTS: readonly string[] = ['random', 'allZero', 'repeating'];
const NUMERICAL_VARIANTS: readonly string[] = ['random'];

interface ImageSize {
  readonly width: number;
  readonly height: number;
}

function imageEntries(sizes: readonly ImageSize[], variants: readonly string[]): MatrixEntry[] {
  const out: MatrixEntry[] = [];
  for (const algorithm of IMAGE_ALGORITHMS) {
    for (const sz of sizes) {
      const entry: MatrixEntry = {
        category: 'image',
        algorithm,
        sizes: [sz.width * sz.height],
        variants,
        params: {
          width: sz.width,
          height: sz.height,
          ...(algorithm === 'gaussianBlur' ? { radius: 3 } : {}),
        },
      };
      out.push(entry);
    }
  }
  return out;
}

function sortEntries(sizes: readonly number[], variants: readonly string[]): MatrixEntry[] {
  return SORT_ALGORITHMS.map((algorithm) => ({
    category: 'sort',
    algorithm,
    sizes,
    variants,
  }));
}

function hashEntries(sizes: readonly number[], variants: readonly string[]): MatrixEntry[] {
  return HASH_ALGORITHMS.map((algorithm) => ({
    category: 'hash',
    algorithm,
    sizes,
    variants,
  }));
}

function numericalEntries(sizes: readonly number[], variants: readonly string[]): MatrixEntry[] {
  return NUMERICAL_ALGORITHMS.map((algorithm) => ({
    category: 'numerical',
    algorithm,
    sizes,
    variants,
  }));
}

/**
 * Hard-wired preset catalog. The `Full` preset is capped at browser-practical
 * sizes — to run the full CLAUDE.md §Test Data matrix, edit this object.
 * Changes here are the only way to alter the configs the dashboard offers.
 */
export const PRESETS: Readonly<Record<PresetName, PresetBlueprint>> = {
  quick: {
    name: 'quick',
    label: 'Quick (< 2 min)',
    description:
      '1 size per category, 2–3 variants. Smoke-tests the pipeline without committing minutes.',
    iterations: { cold: 1, warmup: 5, measure: 30 },
    cooldownMs: 100,
    entries: [
      ...imageEntries([{ width: 64, height: 64 }], IMAGE_VARIANTS),
      ...sortEntries([1_000], ['random', 'alreadySorted']),
      ...hashEntries([1_024], ['random', 'allZero']),
      ...numericalEntries([32], NUMERICAL_VARIANTS),
    ],
  },
  medium: {
    name: 'medium',
    label: 'Medium (~10 min)',
    description: '2–3 sizes per category with full variant set. Useful for thesis-interim runs.',
    iterations: { cold: 1, warmup: 5, measure: 30 },
    cooldownMs: 100,
    entries: [
      ...imageEntries(
        [
          { width: 64, height: 64 },
          { width: 256, height: 256 },
        ],
        IMAGE_VARIANTS,
      ),
      ...sortEntries([1_000, 10_000], ['random', 'alreadySorted', 'fewUnique']),
      ...hashEntries([1_024, 102_400, 1_048_576], HASH_VARIANTS),
      ...numericalEntries([32, 128], NUMERICAL_VARIANTS),
    ],
  },
  full: {
    name: 'full',
    label: 'Full (30+ min)',
    description:
      'Expanded matrix approximating CLAUDE.md §Test Data Specifications, capped at browser-practical sizes.',
    iterations: { cold: 1, warmup: 5, measure: 30 },
    cooldownMs: 100,
    entries: [
      ...imageEntries(
        [
          { width: 640, height: 480 },
          { width: 1920, height: 1080 },
        ],
        IMAGE_VARIANTS,
      ),
      ...sortEntries(
        [1_000, 10_000, 100_000, 1_000_000],
        ['random', 'alreadySorted', 'reverseSorted', 'fewUnique', 'almostSorted'],
      ),
      ...hashEntries([1_024, 102_400, 1_048_576, 10_485_760], HASH_VARIANTS),
      ...numericalEntries([32, 128, 256, 512], NUMERICAL_VARIANTS),
    ],
  },
};

/**
 * Resolve a named preset into a fully-formed `MatrixParams`, filtered by the
 * caller's category / engine selections. This is the single entry point the
 * dashboard uses before handing off to `generateMatrix(...)`.
 */
export function presetMatrix(
  name: PresetName,
  filters: { readonly categories: readonly Category[]; readonly engines: readonly EngineKind[] },
  masterSeed: number,
): MatrixParams {
  const preset = PRESETS[name];
  const filteredEntries = preset.entries.filter((e) => filters.categories.includes(e.category));
  return {
    entries: filteredEntries,
    engines: filters.engines,
    iterations: preset.iterations,
    cooldownMs: preset.cooldownMs,
    masterSeed,
  };
}
