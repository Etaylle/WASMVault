import type { StoredFileMetadata } from '../../persistence/filesSchemas';
import { EmptyState } from '../EmptyState';

import { FileCard } from './FileCard';

export interface FileGridProps {
  readonly files: readonly StoredFileMetadata[];
  readonly selectedId: string | null;
  readonly onSelect: (id: string) => void;
  readonly onDelete: (id: string) => void;
}

export function FileGrid({ files, selectedId, onSelect, onDelete }: FileGridProps) {
  if (files.length === 0) {
    return (
      <EmptyState
        glyph="📁"
        title="No files yet"
        description="Drop files into the upload zone above, or click it to pick files from disk. Uploaded files can then be filtered, sorted, and viewed through either the JS or Wasm engine."
      />
    );
  }
  return (
    <section className="file-grid" aria-label="Files">
      {files.map((file) => (
        <FileCard
          key={file.id}
          file={file}
          isSelected={file.id === selectedId}
          onSelect={onSelect}
          onDelete={onDelete}
        />
      ))}
    </section>
  );
}
