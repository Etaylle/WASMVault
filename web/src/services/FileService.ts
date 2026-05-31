import type { HashEngine } from '../engines/hash/HashEngine';
import type { GaussianRadius, ImageEngine, RGBAImage } from '../engines/image/ImageEngine';
import type { EngineKind } from '../experiment/TestMatrix';
import { bytesToHex } from '../lib/hex';
import type { FilesRepository } from '../persistence/FilesRepository';
import type { StoredFile, StoredFileMetadata } from '../persistence/filesSchemas';
import type { TelemetrySink } from '../telemetry/telemetryService';

export type ImageFilterName = 'grayscale' | 'gaussianBlur' | 'otsuThreshold';

export interface FilterParams {
  readonly radius?: GaussianRadius;
}

export type FileSortKey = 'name' | 'size' | 'uploadedAt' | 'hash';
export type SortDirection = 'asc' | 'desc';

/**
 * Browser decoder for arbitrary image bytes → RGBA. Injected as a dependency
 * so tests can stub it (jsdom has no `createImageBitmap`).
 */
export type ImageDecoder = (bytes: Uint8Array, mimeType: string) => Promise<RGBAImage | null>;

export interface FileServiceDeps {
  readonly repo: FilesRepository;
  readonly hashEngine: HashEngine;
  readonly imageEngine: ImageEngine;
  readonly decodeImage: ImageDecoder;
  readonly now?: () => number;
  /**
   * Engine label forwarded to the telemetry sink so naturalistic
   * entries record whether the action ran under JS or Wasm. Defaults
   * to `'js'` for backwards compatibility with callers that do not
   * care about the distinction (tests).
   */
  readonly engine?: EngineKind;
  /**
   * Opt-in naturalistic telemetry sink (Phase 13). When omitted, the
   * service is entirely silent. Callers that wire up telemetry are
   * responsible for consent + session management — the sink call is
   * a no-op when the user has not granted consent.
   */
  readonly telemetry?: TelemetrySink;
}

export interface UploadResult {
  readonly metadata: StoredFileMetadata;
  readonly wasDuplicate: boolean;
}

/**
 * Orchestrates file-manager operations: hash-on-upload + dedup, image filter
 * via the selected engine, metadata listing, deletion. Pure-service layer —
 * no DOM / React imports, so it's fully unit-testable.
 */
export class FileService {
  constructor(private readonly deps: FileServiceDeps) {}

  async uploadFile(file: File): Promise<UploadResult> {
    const bytes = await readFileBytes(file);
    const hashStart = performance.now();
    const digest = this.deps.hashEngine.sha256(bytes);
    const hashEnd = performance.now();
    const id = bytesToHex(digest);
    const now = this.deps.now ?? Date.now;
    const stored: StoredFile = {
      id,
      name: file.name,
      size: bytes.byteLength,
      mimeType: file.type || 'application/octet-stream',
      uploadedAt: now(),
      bytes,
    };
    const { wasDuplicate } = await this.deps.repo.saveFile(stored);
    this.deps.telemetry?.record({
      action: 'upload',
      algorithm: 'sha256',
      engine: this.deps.engine ?? 'js',
      inputSize: bytes.byteLength,
      durationMs: hashEnd - hashStart,
    });
    const metadata: StoredFileMetadata = {
      id: stored.id,
      name: stored.name,
      size: stored.size,
      mimeType: stored.mimeType,
      uploadedAt: stored.uploadedAt,
    };
    return { metadata, wasDuplicate };
  }

  listFiles(): Promise<StoredFileMetadata[]> {
    return this.deps.repo.listFiles();
  }

  deleteFile(id: string): Promise<void> {
    return this.deps.repo.deleteFile(id);
  }

  async getFile(id: string): Promise<StoredFile | null> {
    return this.deps.repo.getFile(id);
  }

  /**
   * Decodes the stored file, applies the selected filter via the injected
   * engine, and returns an `RGBAImage`. Callers that want a browser
   * `ImageData` can construct one directly: `new ImageData(result.data, w, h)`.
   */
  async applyImageFilter(
    id: string,
    filter: ImageFilterName,
    params: FilterParams = {},
  ): Promise<RGBAImage | null> {
    const stored = await this.deps.repo.getFile(id);
    if (!stored) return null;
    const input = await this.deps.decodeImage(stored.bytes, stored.mimeType);
    if (!input) return null;
    const start = performance.now();
    const result = runFilter(this.deps.imageEngine, input, filter, params);
    const end = performance.now();
    this.deps.telemetry?.record({
      action: 'filter',
      algorithm: filter,
      engine: this.deps.engine ?? 'js',
      inputSize: input.width * input.height,
      durationMs: end - start,
    });
    return result;
  }

  /**
   * Sorts file metadata by the selected key. Uses `Array.sort` with stable
   * comparators — the int-array sort engines from `engines/sort/` don't map
   * naturally to string names, SHA-256 digests, or full 64-bit timestamps.
   * The sort engines are exercised in Phase 8's benchmark view on pure
   * `Int32Array` inputs where they shine.
   */
  sortFiles(
    files: readonly StoredFileMetadata[],
    key: FileSortKey,
    direction: SortDirection,
  ): StoredFileMetadata[] {
    if (files.length < 2) return [...files];
    const sign = direction === 'asc' ? 1 : -1;
    const start = performance.now();
    const result = [...files].sort((a, b) => compareByKey(a, b, key) * sign);
    const end = performance.now();
    this.deps.telemetry?.record({
      action: 'sort',
      algorithm: `array-sort-${key}`,
      engine: 'js',
      inputSize: files.length,
      durationMs: end - start,
    });
    return result;
  }
}

function runFilter(
  engine: ImageEngine,
  input: RGBAImage,
  filter: ImageFilterName,
  params: FilterParams,
): RGBAImage {
  switch (filter) {
    case 'grayscale':
      return engine.grayscale(input);
    case 'gaussianBlur':
      return engine.gaussianBlur(input, params.radius ?? 3);
    case 'otsuThreshold':
      return engine.otsuThreshold(input);
  }
}

function compareByKey(a: StoredFileMetadata, b: StoredFileMetadata, key: FileSortKey): number {
  switch (key) {
    case 'name':
      return a.name.localeCompare(b.name);
    case 'size':
      return a.size - b.size;
    case 'uploadedAt':
      return a.uploadedAt - b.uploadedAt;
    case 'hash':
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  }
}

async function readFileBytes(file: File): Promise<Uint8Array> {
  // `Blob.prototype.arrayBuffer()` isn't always present in jsdom (test env).
  // FileReader is a cross-environment baseline.
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (result instanceof ArrayBuffer) {
        resolve(new Uint8Array(result));
      } else {
        reject(new Error('FileReader returned a non-ArrayBuffer result'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
    reader.readAsArrayBuffer(file);
  });
}

/**
 * Default browser decoder. Uses `createImageBitmap` + `OffscreenCanvas`. Not
 * available in jsdom — callers in tests must pass a stub.
 */
export const browserImageDecoder: ImageDecoder = async (bytes, mimeType) => {
  if (typeof createImageBitmap !== 'function') return null;
  // `.slice()` gives a fresh ArrayBuffer-backed view — modern lib.dom's Blob
  // constructor rejects `ArrayBufferLike`-backed typed arrays.
  const blob = new Blob([bytes.slice()], { type: mimeType || 'application/octet-stream' });
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);
    const data = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    return { width: data.width, height: data.height, data: data.data };
  } finally {
    bitmap.close();
  }
};
