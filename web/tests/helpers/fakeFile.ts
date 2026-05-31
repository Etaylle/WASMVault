import { JsHashEngine } from '../../src/engines/hash/JsHashEngine';
import type { StoredFile } from '../../src/persistence/filesSchemas';

const hasher = new JsHashEngine();

function toHex(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += bytes[i]!.toString(16).padStart(2, '0');
  return s;
}

/** Deterministic StoredFile for tests. `seed` drives the bytes pattern. */
export function makeFakeFile(opts: {
  readonly seed?: number;
  readonly size?: number;
  readonly name?: string;
  readonly mimeType?: string;
  readonly uploadedAt?: number;
}): StoredFile {
  const size = opts.size ?? 16;
  const seed = opts.seed ?? 42;
  const bytes = new Uint8Array(size);
  for (let i = 0; i < size; i++) bytes[i] = (seed * 17 + i * 31) & 0xff;
  const id = toHex(hasher.sha256(bytes));
  return {
    id,
    name: opts.name ?? `file-${seed}.bin`,
    size,
    mimeType: opts.mimeType ?? 'application/octet-stream',
    uploadedAt: opts.uploadedAt ?? 1_700_000_000_000,
    bytes,
  };
}
