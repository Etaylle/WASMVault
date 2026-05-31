import type { StoredFileMetadata } from '../../persistence/filesSchemas';

export interface FileCardProps {
  readonly file: StoredFileMetadata;
  readonly isSelected: boolean;
  readonly onSelect: (id: string) => void;
  readonly onDelete: (id: string) => void;
}

export function FileCard({ file, isSelected, onSelect, onDelete }: FileCardProps) {
  return (
    <article
      className={`file-card ${isSelected ? 'selected' : ''}`}
      onClick={() => onSelect(file.id)}
      aria-selected={isSelected}
    >
      <header>
        <h3 title={file.name}>{file.name}</h3>
        <button
          type="button"
          aria-label={`Delete ${file.name}`}
          onClick={(e) => {
            e.stopPropagation();
            onDelete(file.id);
          }}
        >
          ×
        </button>
      </header>
      <dl>
        <dt>Size</dt>
        <dd>{formatSize(file.size)}</dd>
        <dt>Type</dt>
        <dd>{file.mimeType}</dd>
        <dt>SHA-256</dt>
        <dd className="hash" title={file.id}>
          {file.id.slice(0, 16)}…
        </dd>
      </dl>
    </article>
  );
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
