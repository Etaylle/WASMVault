# WasmVault

A research-grade web application that benchmarks WebAssembly against JavaScript
across four task categories: image processing, sorting, cryptographic hashing
and numerical computation. The same code paths that power a small file manager
are the ones measured under a controlled benchmark harness at `#/benchmark`.

## Build

```bash
./scripts/build-wasm.sh            # compile the Rust crates to WebAssembly
cd web && npm ci && npm run build  # type-check and bundle
```

## Develop

```bash
cd web && npm run dev              # http://localhost:5173
```

## Stack

- Front end: React 18, TypeScript, Vite
- WebAssembly: Rust compiled with `wasm-pack` (`crates/wasm-image`, `wasm-sort`,
  `wasm-crypto`, `wasm-numerical`)
- Storage: IndexedDB
# WASMVault
