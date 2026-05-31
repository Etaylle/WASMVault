import type { FileSortKey, SortDirection } from '../../services/FileService';

export interface SortControlsProps {
  readonly sortKey: FileSortKey;
  readonly direction: SortDirection;
  readonly onChange: (key: FileSortKey, direction: SortDirection) => void;
}

export function SortControls({ sortKey, direction, onChange }: SortControlsProps) {
  return (
    <div className="sort-controls">
      <label>
        Sort by{' '}
        <select
          value={sortKey}
          onChange={(e) => onChange(e.target.value as FileSortKey, direction)}
          aria-label="Sort key"
        >
          <option value="uploadedAt">Uploaded</option>
          <option value="name">Name</option>
          <option value="size">Size</option>
          <option value="hash">Hash</option>
        </select>
      </label>
      <label>
        Direction{' '}
        <select
          value={direction}
          onChange={(e) => onChange(sortKey, e.target.value as SortDirection)}
          aria-label="Sort direction"
        >
          <option value="asc">Ascending</option>
          <option value="desc">Descending</option>
        </select>
      </label>
    </div>
  );
}
