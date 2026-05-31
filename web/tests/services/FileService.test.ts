import { describe, expect, it, vi } from 'vitest';

import { JsHashEngine } from '../../src/engines/hash/JsHashEngine';
import type { GaussianRadius, RGBAImage } from '../../src/engines/image/ImageEngine';
import type { ImageEngine } from '../../src/engines/image/ImageEngine';
import { bytesToHex } from '../../src/lib/hex';
import { InMemoryFilesRepository } from '../../src/persistence/InMemoryFilesRepository';
import {
  FileService,
  type ImageDecoder,
  type ImageFilterName,
} from '../../src/services/FileService';

function makeBrowserFile(name: string, bytes: Uint8Array, mimeType = 'image/png'): File {
  return new File([bytes.slice()], name, { type: mimeType });
}

function fakeImage(w: number, h: number): RGBAImage {
  const data = new Uint8ClampedArray(w * h * 4).fill(0x80);
  return { width: w, height: h, data };
}

function buildService(
  overrides: {
    decoder?: ImageDecoder;
    imageEngine?: ImageEngine;
    now?: () => number;
  } = {},
) {
  const repo = new InMemoryFilesRepository();
  const hashEngine = new JsHashEngine();
  const calls: { filter: string; input: RGBAImage; radius?: number }[] = [];
  const defaultImageEngine: ImageEngine = {
    grayscale: (img) => {
      calls.push({ filter: 'grayscale', input: img });
      return { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) };
    },
    gaussianBlur: (img, radius: GaussianRadius) => {
      calls.push({ filter: 'gaussianBlur', input: img, radius });
      return { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) };
    },
    otsuThreshold: (img) => {
      calls.push({ filter: 'otsuThreshold', input: img });
      return { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) };
    },
  };
  const decoder: ImageDecoder = overrides.decoder ?? (async () => fakeImage(2, 2));
  const service = new FileService({
    repo,
    hashEngine,
    imageEngine: overrides.imageEngine ?? defaultImageEngine,
    decodeImage: decoder,
    ...(overrides.now ? { now: overrides.now } : {}),
  });
  return { service, repo, calls };
}

describe('FileService.uploadFile', () => {
  it('hashes bytes, persists, and returns metadata sans bytes', async () => {
    const { service, repo } = buildService({ now: () => 5000 });
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const file = makeBrowserFile('a.bin', bytes);
    const { metadata, wasDuplicate } = await service.uploadFile(file);

    const expectedId = bytesToHex(new JsHashEngine().sha256(bytes));
    expect(metadata.id).toBe(expectedId);
    expect(metadata.name).toBe('a.bin');
    expect(metadata.size).toBe(4);
    expect(metadata.uploadedAt).toBe(5000);
    expect('bytes' in metadata).toBe(false);
    expect(wasDuplicate).toBe(false);
    const roundTripped = await repo.getFile(metadata.id);
    expect(Array.from(roundTripped!.bytes)).toEqual([1, 2, 3, 4]);
  });

  it('reports a second upload of identical bytes as a duplicate', async () => {
    const { service } = buildService();
    const bytes = new Uint8Array([7, 7, 7, 7]);
    const first = await service.uploadFile(makeBrowserFile('a.bin', bytes));
    const second = await service.uploadFile(makeBrowserFile('b.bin', bytes));
    expect(first.wasDuplicate).toBe(false);
    expect(second.wasDuplicate).toBe(true);
    expect(second.metadata.id).toBe(first.metadata.id);
  });

  it('falls back to application/octet-stream for files without a type', async () => {
    const { service } = buildService();
    const bytes = new Uint8Array([0]);
    const file = new File([bytes], 'x', { type: '' });
    const { metadata } = await service.uploadFile(file);
    expect(metadata.mimeType).toBe('application/octet-stream');
  });
});

describe('FileService.listFiles + deleteFile + getFile', () => {
  it('delegates to the repository', async () => {
    const { service } = buildService();
    const fileA = makeBrowserFile('a.bin', new Uint8Array([1]));
    const fileB = makeBrowserFile('b.bin', new Uint8Array([2]));
    await service.uploadFile(fileA);
    await service.uploadFile(fileB);
    const listed = await service.listFiles();
    expect(listed).toHaveLength(2);
    await service.deleteFile(listed[0]!.id);
    const remaining = await service.listFiles();
    expect(remaining).toHaveLength(1);
  });
});

describe('FileService.applyImageFilter', () => {
  it('returns null for a missing id', async () => {
    const { service } = buildService();
    expect(await service.applyImageFilter('missing', 'grayscale')).toBeNull();
  });

  it('returns null when the decoder yields null', async () => {
    const { service } = buildService({ decoder: async () => null });
    const up = await service.uploadFile(makeBrowserFile('x', new Uint8Array([1, 2, 3])));
    expect(await service.applyImageFilter(up.metadata.id, 'grayscale')).toBeNull();
  });

  it.each(['grayscale', 'gaussianBlur', 'otsuThreshold'] as const)(
    'calls the engine method for filter %s',
    async (filter: ImageFilterName) => {
      const { service, calls } = buildService();
      const up = await service.uploadFile(makeBrowserFile('x.png', new Uint8Array([1])));
      const out = await service.applyImageFilter(up.metadata.id, filter, { radius: 7 });
      expect(out).not.toBeNull();
      expect(out!.width).toBe(2);
      expect(out!.height).toBe(2);
      expect(calls[0]!.filter).toBe(filter);
      if (filter === 'gaussianBlur') {
        expect(calls[0]!.radius).toBe(7);
      }
    },
  );

  it('passes the decoded image to the engine at its native dimensions', async () => {
    const decoder = vi.fn<ImageDecoder>(async () => fakeImage(8, 4));
    const { service, calls } = buildService({ decoder });
    const up = await service.uploadFile(makeBrowserFile('x.png', new Uint8Array([1])));
    await service.applyImageFilter(up.metadata.id, 'grayscale');
    expect(calls[0]!.input.width).toBe(8);
    expect(calls[0]!.input.height).toBe(4);
  });
});

describe('FileService.sortFiles', () => {
  function sortable(
    n: number,
    overrides: Partial<{ id: string; name: string; size: number; uploadedAt: number }> = {},
  ) {
    return {
      id: overrides.id ?? `id-${n}`,
      name: overrides.name ?? `name-${n}`,
      size: overrides.size ?? n * 100,
      mimeType: 'application/octet-stream',
      uploadedAt: overrides.uploadedAt ?? n * 1_000,
    };
  }

  it('empty / single-element inputs pass through', () => {
    const { service } = buildService();
    expect(service.sortFiles([], 'size', 'asc')).toEqual([]);
    const one = [sortable(1)];
    expect(service.sortFiles(one, 'size', 'asc')).toEqual(one);
  });

  it('sorts by size ascending / descending', () => {
    const { service } = buildService();
    const files = [sortable(3), sortable(1), sortable(2)];
    expect(service.sortFiles(files, 'size', 'asc').map((f) => f.size)).toEqual([100, 200, 300]);
    expect(service.sortFiles(files, 'size', 'desc').map((f) => f.size)).toEqual([300, 200, 100]);
  });

  it('sorts by name using localeCompare', () => {
    const { service } = buildService();
    const files = [
      sortable(0, { name: 'banana' }),
      sortable(1, { name: 'apple' }),
      sortable(2, { name: 'cherry' }),
    ];
    const asc = service.sortFiles(files, 'name', 'asc').map((f) => f.name);
    expect(asc).toEqual(['apple', 'banana', 'cherry']);
  });

  it('sorts by uploadedAt', () => {
    const { service } = buildService();
    const files = [
      sortable(1, { uploadedAt: 3000 }),
      sortable(2, { uploadedAt: 1000 }),
      sortable(3, { uploadedAt: 2000 }),
    ];
    expect(service.sortFiles(files, 'uploadedAt', 'asc').map((f) => f.uploadedAt)).toEqual([
      1000, 2000, 3000,
    ]);
  });

  it('sorts by hash (lexicographic on id)', () => {
    const { service } = buildService();
    const files = [
      sortable(1, { id: 'cccc' }),
      sortable(2, { id: 'aaaa' }),
      sortable(3, { id: 'bbbb' }),
    ];
    expect(service.sortFiles(files, 'hash', 'asc').map((f) => f.id)).toEqual([
      'aaaa',
      'bbbb',
      'cccc',
    ]);
  });
});
