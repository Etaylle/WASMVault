import type { FilesRepository } from './FilesRepository';
import type { StoredFile, StoredFileMetadata } from './filesSchemas';

export class InMemoryFilesRepository implements FilesRepository {
  private readonly metadata = new Map<string, StoredFileMetadata>();
  private readonly bytes = new Map<string, Uint8Array>();

  async saveFile(file: StoredFile): Promise<{ wasDuplicate: boolean }> {
    if (this.metadata.has(file.id)) {
      return { wasDuplicate: true };
    }
    const { bytes, ...meta } = file;
    this.metadata.set(file.id, structuredClone(meta));
    this.bytes.set(file.id, structuredClone(bytes));
    return { wasDuplicate: false };
  }

  async getFile(id: string): Promise<StoredFile | null> {
    const meta = this.metadata.get(id);
    const bytes = this.bytes.get(id);
    if (!meta || !bytes) return null;
    return structuredClone({ ...meta, bytes }) as StoredFile;
  }

  async listFiles(): Promise<StoredFileMetadata[]> {
    return Array.from(this.metadata.values())
      .map((m) => structuredClone(m) as StoredFileMetadata)
      .sort((a, b) => b.uploadedAt - a.uploadedAt);
  }

  async deleteFile(id: string): Promise<void> {
    this.metadata.delete(id);
    this.bytes.delete(id);
  }
}
