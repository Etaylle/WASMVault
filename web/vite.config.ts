import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { execSync } from 'node:child_process';

import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vitest/config';

// Cross-origin isolation (COOP/COEP) unlocks 5 µs `performance.now()`
// resolution in the dev + preview servers. Without it the browser caps the
// clock at 100 µs for Spectre mitigation, which blurs the shortest runs.
const crossOriginIsolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
} as const;

// Phase 11.1 — git short sha injected as a compile-time constant.
// Falls back to 'uncommitted' when the working tree is not a git repo
// (CI image without .git, tarball install, etc.). Recomputed per Vite
// config load, so `npm run dev` reflects the current commit.
function readGitSha(): string {
  try {
    return execSync('git rev-parse --short HEAD', {
      cwd: join(__dirname, '..'),
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
  } catch {
    return 'uncommitted';
  }
}

// Phase 11.2 — a post-build hook emits `dist/provenance.json` next to
// `index.html`. It carries a SHA-256 of every bundled `.wasm` artifact
// and of the main JS chunk, keyed by filename. The runtime fetches
// this file and attaches it to every saved run so that the
// measurement is cryptographically tied to the code that produced it.
function provenancePlugin(): Plugin {
  return {
    name: 'wasmvault-provenance',
    apply: 'build',
    closeBundle() {
      const distDir = join(__dirname, 'dist');
      const provenance = {
        gitSha: readGitSha(),
        wasmHashes: hashAssets(distDir, (name) => name.endsWith('.wasm')),
        jsBundleHashes: hashAssets(
          distDir,
          (name) => name.endsWith('.js') && !name.includes('.worker-'),
        ),
      };
      writeFileSync(join(distDir, 'provenance.json'), JSON.stringify(provenance, null, 2), 'utf8');
    },
  };
}

// In dev mode the build plugin doesn't run, so `/provenance.json`
// 404s and every run records null hashes. Mirror the file out of
// `dist/` if it exists (i.e. user has run `npm run build` at least
// once) so dev measurements still record provenance. Thesis-grade
// runs should use the preview server against the built bundle.
function devProvenancePlugin(): Plugin {
  return {
    name: 'wasmvault-provenance-dev',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/provenance.json', (_req, res, next) => {
        const distFile = join(__dirname, 'dist', 'provenance.json');
        if (!existsSync(distFile)) {
          next();
          return;
        }
        res.setHeader('content-type', 'application/json');
        res.end(readFileSync(distFile));
      });
    },
  };
}

function hashAssets(distDir: string, accept: (name: string) => boolean): Record<string, string> {
  const out: Record<string, string> = {};
  let entries: string[];
  try {
    entries = readdirSync(distDir, { recursive: true }) as string[];
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (typeof entry !== 'string') continue;
    if (!accept(entry)) continue;
    const full = join(distDir, entry);
    try {
      const bytes = readFileSync(full);
      const hash = createHash('sha256').update(bytes).digest('hex');
      // Normalise to forward slashes so the JSON is stable across OS.
      out[relative(distDir, full).split('\\').join('/')] = hash;
    } catch {
      // Skip unreadable entries (symlinks, dangling paths) silently.
    }
  }
  return out;
}

export default defineConfig({
  plugins: [react(), provenancePlugin(), devProvenancePlugin()],
  define: {
    __WASMVAULT_GIT_SHA__: JSON.stringify(readGitSha()),
  },
  server: {
    headers: crossOriginIsolationHeaders,
  },
  preview: {
    headers: crossOriginIsolationHeaders,
  },
  build: {
    // `bootstrap.ts` dynamically imports `node:fs`/`node:url` only under
    // Vitest + Node (gated by `process.versions.node`). Marking them as
    // external silences the browser-compat warning — the guarded branch is
    // unreachable in the browser bundle at runtime.
    //
    // `manualChunks` peels the two heaviest third-party libraries into
    // separate assets so app-code edits don't invalidate the Recharts /
    // React caches in the user's browser.
    rollupOptions: {
      external: ['node:fs', 'node:url'],
      output: {
        manualChunks: {
          recharts: ['recharts'],
          react: ['react', 'react-dom', 'react-dom/client'],
        },
      },
    },
  },
  worker: {
    // Module format enables code-splitting, which is required when the worker's
    // dependency graph has dynamic `import()` (bootstrap.ts → node:fs/url).
    format: 'es',
    rollupOptions: {
      external: ['node:fs', 'node:url'],
    },
  },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
  },
});
