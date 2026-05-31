import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

import type { FilesRepository } from './FilesRepository';
import { FILES_SCHEMA_VERSION, type StoredFile, type StoredFileMetadata } from './filesSchemas';

export const DEFAULT_FILES_DB_NAME = 'wasmvault-files';

interface FilesDbSchema extends DBSchema {
  filesMetadata: {
    key: string;
    value: StoredFileMetadata;
    indexes: { byUploadedAt: number };
  };
  fileBytes: {
    key: string;
    value: { id: string; bytes: Uint8Array };
  };
}

/**
 * File repository backed by a dedicated IndexedDB database. Split into two
 * stores: cheap metadata (for the file grid) + heavy bytes (fetched only
 * when the user opens a file).
 */
export class IndexedDBFilesRepository implements FilesRepository {
  constructor(private readonly db: IDBPDatabase<FilesDbSchema>) {}

  static async open(name: string = DEFAULT_FILES_DB_NAME): Promise<IndexedDBFilesRepository> {
    const db = await openDB<FilesDbSchema>(name, FILES_SCHEMA_VERSION, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          const meta = db.createObjectStore('filesMetadata', { keyPath: 'id' });
          meta.createIndex('byUploadedAt', 'uploadedAt');
          db.createObjectStore('fileBytes', { keyPath: 'id' });
        }
      },
    });
    return new IndexedDBFilesRepository(db);
  }

  close(): void {
    this.db.close();
  }

  async saveFile(file: StoredFile): Promise<{ wasDuplicate: boolean }> {
    const tx = this.db.transaction(['filesMetadata', 'fileBytes'], 'readwrite');
    const existing = await tx.objectStore('filesMetadata').get(file.id);
    if (existing) {
      await tx.done;
      return { wasDuplicate: true };
    }
    const { bytes, ...meta } = file;
    await tx.objectStore('filesMetadata').put(meta);
    await tx.objectStore('fileBytes').put({ id: file.id, bytes });
    await tx.done;
    return { wasDuplicate: false };
  }

  async getFile(id: string): Promise<StoredFile | null> {
    const tx = this.db.transaction(['filesMetadata', 'fileBytes'], 'readonly');
    const meta = await tx.objectStore('filesMetadata').get(id);
    if (!meta) {
      await tx.done;
      return null;
    }
    const bytesRow = await tx.objectStore('fileBytes').get(id);
    await tx.done;
    if (!bytesRow) return null;
    return { ...meta, bytes: bytesRow.bytes };
  }

  async listFiles(): Promise<StoredFileMetadata[]> {
    // Reading via the `byUploadedAt` index gives us ASC order natively; we
    // reverse to DESC so newest appears first.
    const sorted = await this.db.getAllFromIndex('filesMetadata', 'byUploadedAt');
    sorted.reverse();
    return sorted;
  }

  async deleteFile(id: string): Promise<void> {
    const tx = this.db.transaction(['filesMetadata', 'fileBytes'], 'readwrite');
    await tx.objectStore('filesMetadata').delete(id);
    await tx.objectStore('fileBytes').delete(id);
    await tx.done;
  }
}
