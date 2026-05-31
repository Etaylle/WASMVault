import type { GaussianRadius } from '../../engines/image/ImageEngine';
import type { ImageFilterName } from '../../services/FileService';

export interface FilterControlsProps {
  readonly filter: ImageFilterName;
  readonly radius: GaussianRadius;
  readonly onFilterChange: (filter: ImageFilterName) => void;
  readonly onRadiusChange: (radius: GaussianRadius) => void;
  readonly onApply: () => void;
  readonly busy: boolean;
}

export function FilterControls({
  filter,
  radius,
  onFilterChange,
  onRadiusChange,
  onApply,
  busy,
}: FilterControlsProps) {
  return (
    <div className="filter-controls">
      <label>
        Filter{' '}
        <select
          value={filter}
          onChange={(e) => onFilterChange(e.target.value as ImageFilterName)}
          aria-label="Image filter"
          disabled={busy}
        >
          <option value="grayscale">Grayscale</option>
          <option value="gaussianBlur">Gaussian Blur</option>
          <option value="otsuThreshold">Otsu Threshold</option>
        </select>
      </label>
      {filter === 'gaussianBlur' && (
        <label>
          Radius{' '}
          <select
            value={radius}
            onChange={(e) => onRadiusChange(Number(e.target.value) as GaussianRadius)}
            aria-label="Blur radius"
            disabled={busy}
          >
            <option value="3">3</option>
            <option value="7">7</option>
            <option value="15">15</option>
            <option value="31">31</option>
          </select>
        </label>
      )}
      <button type="button" className="btn btn--primary" onClick={onApply} disabled={busy}>
        Apply filter
      </button>
    </div>
  );
}
