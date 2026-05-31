import { beforeEach, describe, expect, it } from 'vitest';

import type { FilesRepository } from '../../src/persistence/FilesRepository';

import { makeFakeFile } from './fakeFile';

export function filesRepositoryContractSpecs(
  label: string,
  factory: () => Promise<FilesRepository>,
): void {
  describe(`${label} — FilesRepository contract`, () => {
    let repo: FilesRepository;

    beforeEach(async () => {
      repo = await factory();
    });

    it('saves + reloads a file byte-for-byte', async () => {
      const file = makeFakeFile({ seed: 1, size: 32 });
      const { wasDuplicate } = await repo.saveFile(file);
      expect(wasDuplicate).toBe(false);
      const loaded = await repo.getFile(file.id);
      expect(loaded).not.toBeNull();
      expect(loaded!.id).toBe(file.id);
      expect(loaded!.name).toBe(file.name);
      expect(loaded!.size).toBe(file.size);
      expect(loaded!.mimeType).toBe(file.mimeType);
      expect(loaded!.uploadedAt).toBe(file.uploadedAt);
      expect(Array.from(loaded!.bytes)).toEqual(Array.from(file.bytes));
    });

    it('returns null for a missing id', async () => {
      expect(await repo.getFile('does-not-exist')).toBeNull();
    });

    it('flags a second save of the same id as a duplicate', async () => {
      const file = makeFakeFile({ seed: 2 });
      await repo.saveFile(file);
      const second = await repo.saveFile(file);
      expect(second.wasDuplicate).toBe(true);
    });

    it('listFiles returns metadata only (no bytes field) sorted DESC by uploadedAt', async () => {
      const a = makeFakeFile({ seed: 1, uploadedAt: 1000, name: 'a.bin' });
      const b = makeFakeFile({ seed: 2, uploadedAt: 3000, name: 'b.bin' });
      const c = makeFakeFile({ seed: 3, uploadedAt: 2000, name: 'c.bin' });
      await repo.saveFile(a);
      await repo.saveFile(b);
      await repo.saveFile(c);
      const listed = await repo.listFiles();
      expect(listed.map((m) => m.name)).toEqual(['b.bin', 'c.bin', 'a.bin']);
      for (const entry of listed) {
        expect(entry).not.toHaveProperty('bytes');
      }
    });

    it('deleteFile removes metadata + bytes', async () => {
      const file = makeFakeFile({ seed: 4 });
      await repo.saveFile(file);
      await repo.deleteFile(file.id);
      expect(await repo.getFile(file.id)).toBeNull();
      expect(await repo.listFiles()).toEqual([]);
    });

    it('mutating a saved file after the call does not leak into storage', async () => {
      const file = makeFakeFile({ seed: 5, size: 16 });
      await repo.saveFile(file);
      (file.bytes as Uint8Array)[0] = 0xff;
      const loaded = await repo.getFile(file.id);
      expect(loaded!.bytes[0]).not.toBe(0xff);
    });

    it('mutating a loaded file does not leak back into storage', async () => {
      const file = makeFakeFile({ seed: 6, size: 16 });
      await repo.saveFile(file);
      const loaded = await repo.getFile(file.id);
      (loaded!.bytes as Uint8Array)[0] = 0xff;
      const reloaded = await repo.getFile(file.id);
      expect(reloaded!.bytes[0]).toBe(file.bytes[0]);
    });

    it('stores multiple distinct files in parallel', async () => {
      const files = [
        makeFakeFile({ seed: 7, uploadedAt: 100 }),
        makeFakeFile({ seed: 8, uploadedAt: 200 }),
        makeFakeFile({ seed: 9, uploadedAt: 300 }),
      ];
      for (const f of files) await repo.saveFile(f);
      const listed = await repo.listFiles();
      expect(listed).toHaveLength(3);
      expect(new Set(listed.map((f) => f.id))).toEqual(new Set(files.map((f) => f.id)));
    });
  });
}
