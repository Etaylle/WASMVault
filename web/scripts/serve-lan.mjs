#!/usr/bin/env node
// Tiny HTTPS server that exposes the built `dist/` to other devices
// on the same LAN, with the COOP/COEP/CORP headers required for
// `crossOriginIsolated` (the 5–20 µs `performance.now()` resolution
// the benchmark relies on).
//
// One-time setup (see REPRO_INSTRUCTIONS.md):
//   brew install mkcert
//   mkcert -install
//   cd web && mkdir -p certs && cd certs
//   mkcert <mac-lan-ip> localhost 127.0.0.1
//   mv <mac-lan-ip>+2.pem cert.pem && mv <mac-lan-ip>+2-key.pem key.pem
//
// Run with:
//   npm run serve:lan            # defaults: dist/, certs/cert.pem, 4173
//   PORT=4444 npm run serve:lan
//
// Then on each device install the mkcert root CA and open the URL the
// script prints on startup.

import { createServer } from 'node:https';
import { readFileSync, statSync, createReadStream } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const WEB_ROOT = resolve(HERE, '..');
const DIST = resolve(WEB_ROOT, 'dist');
const CERT_DIR = resolve(WEB_ROOT, 'certs');
const PORT = Number(process.env.PORT ?? 4173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

const SECURITY_HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
  // No HSTS — mkcert is local-CA, not a public chain. Avoid pinning.
};

function loadCert() {
  try {
    return {
      key: readFileSync(join(CERT_DIR, 'key.pem')),
      cert: readFileSync(join(CERT_DIR, 'cert.pem')),
    };
  } catch (err) {
    console.error(
      `\nMissing certificate at ${CERT_DIR}/cert.pem + key.pem.\n` +
        `Run the one-time mkcert setup (see REPRO_INSTRUCTIONS.md).\n`,
    );
    throw err;
  }
}

function safePath(urlPath) {
  // Prevent path traversal. Resolve against DIST and check the result is inside.
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  const candidate = normalize(join(DIST, decoded));
  if (!candidate.startsWith(DIST + sep) && candidate !== DIST) return null;
  return candidate;
}

function serveFile(req, res, filePath) {
  let resolved = filePath;
  try {
    const st = statSync(resolved);
    if (st.isDirectory()) resolved = join(resolved, 'index.html');
  } catch {
    // Fall through to SPA index.
  }
  try {
    statSync(resolved);
  } catch {
    // SPA fallback so deep links (`#/benchmark`) work after refresh.
    resolved = join(DIST, 'index.html');
  }
  const ext = extname(resolved).toLowerCase();
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'content-type': MIME[ext] ?? 'application/octet-stream',
    'cache-control': 'no-store',
  });
  createReadStream(resolved).pipe(res);
}

function lanAddresses() {
  const out = [];
  for (const list of Object.values(networkInterfaces())) {
    if (!list) continue;
    for (const i of list) {
      if (i.family === 'IPv4' && !i.internal) out.push(i.address);
    }
  }
  return out;
}

try {
  statSync(DIST);
} catch {
  console.error(`\nMissing build at ${DIST}. Run \`npm run build\` first.\n`);
  process.exit(1);
}

const server = createServer(loadCert(), (req, res) => {
  const file = safePath(req.url ?? '/');
  if (!file) {
    res.writeHead(400).end('bad path');
    return;
  }
  serveFile(req, res, file);
});

server.listen(PORT, () => {
  const addrs = lanAddresses();
  console.log('\nWasmVault LAN server — COI headers enabled');
  console.log(`Serving:  ${DIST}`);
  console.log(`Local:    https://localhost:${PORT}/`);
  for (const ip of addrs) console.log(`LAN:      https://${ip}:${PORT}/`);
  console.log('\nEach device must trust the mkcert root CA — see REPRO_INSTRUCTIONS.md.\n');
});
