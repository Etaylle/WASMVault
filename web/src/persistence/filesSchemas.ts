/**
 * Persistent representation of an uploaded file. `id` is the SHA-256 hex
 * digest of the file's raw bytes — two uploads of identical content produce
 * the same id and the repository treats them as a single entry.
 */
export interface StoredFileMetadata {
  readonly id: string;
  readonly name: string;
  readonly size: number;
  readonly mimeType: string;
  readonly uploadedAt: number; // epoch ms
}

export interface StoredFile extends StoredFileMetadata {
  readonly bytes: Uint8Array;
}

export const FILES_SCHEMA_VERSION = 1 as const;
