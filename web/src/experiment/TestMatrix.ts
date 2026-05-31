import { Mulberry32 } from '../lib/prng';

export type Category = 'image' | 'sort' | 'hash' | 'numerical';
export type EngineKind = 'js' | 'wasm';

export interface Iterations {
  readonly cold: number;
  readonly warmup: number;
  readonly measure: number;
}

export interface TestConfig {
  readonly id: string;
  readonly category: Category;
  readonly algorithm: string;
  /** Input size — bytes for hash, element count for sort, pixel count for image. */
  readonly size: number;
  /** Input-distribution name (e.g., 'random', 'alreadySorted', 'allZero'). */
  readonly variant: string;
  readonly engine: EngineKind;
  /** Per-config deterministic seed derived from masterSeed. */
  readonly seed: number;
  readonly iterations: Iterations;
  readonly cooldownMs: number;
  /** Algorithm-specific parameters (e.g., `{ radius: 3, width: 640, height: 480 }`). */
  readonly params: Readonly<Record<string, number | string>>;
}

export interface MatrixEntry {
  readonly category: Category;
  readonly algorithm: string;
  readonly sizes: readonly number[];
  readonly variants: readonly string[];
  readonly params?: Readonly<Record<string, number | string>>;
}

export interface MatrixParams {
  readonly entries: readonly MatrixEntry[];
  readonly engines: readonly EngineKind[];
  readonly iterations: Iterations;
  readonly cooldownMs: number;
  /** Seed for (a) Fisher-Yates shuffle and (b) per-config input seed derivation. */
  readonly masterSeed: number;
}

export function generateMatrix(params: MatrixParams): TestConfig[] {
  const configs: TestConfig[] = [];
  for (const entry of params.entries) {
    for (const size of entry.sizes) {
      for (const variant of entry.variants) {
        // Seed is derived from the engine-invariant group key so paired
        // JS/Wasm configs receive identical generated inputs. Without
        // this, parity validation between engines is structurally
        // broken — the two engines see different bytes and any
        // output difference is attributable to the input, not to
        // engine divergence.
        const groupKey = `${entry.category}:${entry.algorithm}:${size}:${variant}`;
        const seed = deriveSeed(params.masterSeed, groupKey);
        for (const engine of params.engines) {
          const id = `${groupKey}:${engine}`;
          configs.push({
            id,
            category: entry.category,
            algorithm: entry.algorithm,
            size,
            variant,
            engine,
            seed,
            iterations: params.iterations,
            cooldownMs: params.cooldownMs,
            params: Object.freeze({ ...(entry.params ?? {}) }),
          });
        }
      }
    }
  }
  return new Mulberry32(params.masterSeed).shuffle(configs);
}

/**
 * Derives a reproducible per-config seed from a master seed + config id via
 * an FNV-1a hash of the id XOR'd with the master seed. Deterministic and
 * cheap to compute — same inputs always produce the same seed.
 */
export function deriveSeed(masterSeed: number, id: string): number {
  let hash = 2_166_136_261;
  for (let i = 0; i < id.length; i++) {
    hash = Math.imul(hash ^ id.charCodeAt(i), 16_777_619) >>> 0;
  }
  return (hash ^ (masterSeed >>> 0)) >>> 0;
}
