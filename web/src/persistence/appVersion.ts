/**
 * Code provenance (Phase 11.1 + 11.2).
 *
 * Every saved run carries an `AppVersion` stamped with:
 *   - `gitSha` — the short commit the app was built from (injected at
 *     Vite config time; `'uncommitted'` outside a git checkout).
 *   - `wasmHashes` — SHA-256 per `.wasm` artifact in the build output,
 *     keyed by filename. Catches a tampered or out-of-date Wasm blob
 *     that the git SHA alone would not detect (different wasm-pack
 *     version, different wasm-opt passes, etc.).
 *   - `jsBundleHashes` — SHA-256 per bundled JS chunk (excluding the
 *     worker, which is hashed in its own key). Belts-and-suspenders
 *     against build-tool drift that reuses the same git SHA.
 *
 * In production the hashes are read from `/provenance.json`, emitted
 * by the `wasmvault-provenance` Vite plugin. In dev mode that file
 * does not exist — the resolver returns `null` for the hash maps so
 * the UI can flag "dev build, not reproducibility-tracked".
 */

export interface AppVersion {
  readonly gitSha: string;
  readonly wasmHashes: Readonly<Record<string, string>> | null;
  readonly jsBundleHashes: Readonly<Record<string, string>> | null;
}

export interface ProvenanceFetcher {
  (url: string): Promise<{ ok: boolean; json(): Promise<unknown> }>;
}

let memoised: Promise<AppVersion> | null = null;

/**
 * Returns the resolved `AppVersion`, memoised per session. The first
 * call fetches `/provenance.json` (prod) or returns a dev stub. All
 * subsequent calls return the same promise.
 */
export function resolveAppVersion(
  options: { fetcher?: ProvenanceFetcher; isProd?: boolean; provenanceUrl?: string } = {},
): Promise<AppVersion> {
  if (memoised) return memoised;
  memoised = resolveFresh(options);
  return memoised;
}

/** Reset the module cache — test-only escape hatch. */
export function __resetAppVersionForTests(): void {
  memoised = null;
}

async function resolveFresh(options: {
  fetcher?: ProvenanceFetcher;
  isProd?: boolean;
  provenanceUrl?: string;
}): Promise<AppVersion> {
  const gitSha = typeof __WASMVAULT_GIT_SHA__ === 'string' ? __WASMVAULT_GIT_SHA__ : 'unknown';
  const isProd = options.isProd ?? import.meta.env.PROD;
  if (!isProd) {
    return { gitSha, wasmHashes: null, jsBundleHashes: null };
  }
  const fetcher = options.fetcher ?? ((url: string) => fetch(url));
  const url = options.provenanceUrl ?? '/provenance.json';
  try {
    const response = await fetcher(url);
    if (!response.ok) {
      return { gitSha, wasmHashes: null, jsBundleHashes: null };
    }
    const body = (await response.json()) as {
      gitSha?: unknown;
      wasmHashes?: unknown;
      jsBundleHashes?: unknown;
    };
    return {
      gitSha: typeof body.gitSha === 'string' ? body.gitSha : gitSha,
      wasmHashes: normaliseHashMap(body.wasmHashes),
      jsBundleHashes: normaliseHashMap(body.jsBundleHashes),
    };
  } catch {
    return { gitSha, wasmHashes: null, jsBundleHashes: null };
  }
}

function normaliseHashMap(raw: unknown): Record<string, string> | null {
  if (!raw || typeof raw !== 'object') return null;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'string' && /^[0-9a-f]{64}$/.test(v)) {
      out[k] = v;
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}
