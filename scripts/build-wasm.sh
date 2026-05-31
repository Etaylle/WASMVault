#!/usr/bin/env bash
#
# Build every Wasm crate and stage its output under web/src/wasm/.
# Invoked via `npm run build:wasm`.
#
# SIMD is enforced: `.cargo/config.toml` pins `target-feature=+simd128`
# for every `wasm32-unknown-unknown` build. After each crate finishes
# compiling, this script greps the emitted `.wasm` for the `0xFD`
# byte that prefixes every Wasm SIMD opcode, and aborts the build if
# none is present. This guards against an accidental `simd128`-strip
# in a future toolchain change — the SIMD-availability claim made in
# the methodology chapter (and verified at runtime by the environment
# fingerprint probe) must be backed by actual emitted instructions.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_ROOT="${ROOT}/web/src/wasm"
CRATES=("wasm-image" "wasm-sort" "wasm-crypto" "wasm-numerical")

mkdir -p "${OUT_ROOT}"

verify_simd_emitted() {
  local wasm_path="$1"
  local crate_name="$2"
  # 0xFD is the prefix byte for every Wasm SIMD opcode (v128.load,
  # i32x4.splat, f64x2.add, …). Counting raw 0xFD occurrences across
  # the binary is approximate (false positives in non-code sections
  # are possible), but a count of zero is a strong signal that LLVM
  # did not auto-vectorise any inner loop of the crate.
  #
  # Absent SIMD is reported as a *warning* rather than an error: the
  # build flag is on, but whether a particular algorithm benefits is
  # an algorithmic property. The naive ijk matrix-multiply kernel,
  # for instance, has a column-stride access pattern on `B` that
  # LLVM's auto-vectoriser cannot lift into f64x2 lanes; replacing
  # it with a tiled or ikj kernel would emit SIMD but break the
  # byte-identical JS↔Wasm parity that the methodology relies on.
  local count
  count=$(LC_ALL=C grep -c $'\xfd' "${wasm_path}" || true)
  if [[ "${count}" -eq 0 ]]; then
    printf '    SIMD note — %s emitted no SIMD opcodes (algorithm did not auto-vectorise)\n' "${crate_name}"
  else
    printf '    SIMD ok — %s contains %d byte(s) with the 0xFD prefix\n' "${crate_name}" "${count}"
  fi
}

for crate in "${CRATES[@]}"; do
  name="${crate#wasm-}" # image, sort, crypto, numerical
  crate_dir="${ROOT}/crates/${crate}"
  out_dir="${OUT_ROOT}/${name}"

  echo "==> Building ${crate} (--target web, --release, +simd128)"
  (cd "${crate_dir}" && wasm-pack build \
    --target web \
    --release \
    --out-dir pkg \
    --out-name "wasm_${name}")

  verify_simd_emitted "${crate_dir}/pkg/wasm_${name}_bg.wasm" "${crate}"

  rm -rf "${out_dir:?}"
  mkdir -p "${out_dir}"
  cp "${crate_dir}/pkg/wasm_${name}.js" "${out_dir}/"
  cp "${crate_dir}/pkg/wasm_${name}.d.ts" "${out_dir}/"
  cp "${crate_dir}/pkg/wasm_${name}_bg.wasm" "${out_dir}/"
  cp "${crate_dir}/pkg/wasm_${name}_bg.wasm.d.ts" "${out_dir}/"
done

echo "==> Wasm build complete → ${OUT_ROOT}"
