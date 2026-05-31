import type { StoredFile, StoredFileMetadata } from './filesSchemas';

/**
 * Persistence contract for uploaded files. Two implementations:
 * `IndexedDBFilesRepository` for production (separate IDB database from the
 * run repository) and `InMemoryFilesRepository` for tests + UI mocking.
 *
 * `listFiles()` returns metadata only — not bytes — because file-list views
 * must not load hundreds of MB into memory. `getFile()` returns the full
 * `StoredFile` when the bytes are actually needed (filter application,
 * detailed view).
 *
 * `saveFile()` is idempotent by id: re-saving identical bytes (same SHA-256)
 * is a no-op and *must not* create a duplicate row.
 */
export interface FilesRepository {
  saveFile(file: StoredFile): Promise<{ wasDuplicate: boolean }>;
  getFile(id: string): Promise<StoredFile | null>;
  listFiles(): Promise<StoredFileMetadata[]>;
  deleteFile(id: string): Promise<void>;
}
