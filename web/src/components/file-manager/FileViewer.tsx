import { useCallback, useEffect, useRef, useState } from 'react';

import { useFileManager } from '../../context/FileManagerContext';
import type { GaussianRadius, RGBAImage } from '../../engines/image/ImageEngine';
import type { StoredFileMetadata } from '../../persistence/filesSchemas';
import type { ImageFilterName } from '../../services/FileService';

import { FilterControls } from './FilterControls';

export interface FileViewerProps {
  readonly file: StoredFileMetadata;
}

export function FileViewer({ file }: FileViewerProps) {
  const { applyImageFilter, getFile } = useFileManager();
  const [filter, setFilter] = useState<ImageFilterName>('grayscale');
  const [radius, setRadius] = useState<GaussianRadius>(3);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const originalRef = useRef<HTMLCanvasElement | null>(null);
  const filteredRef = useRef<HTMLCanvasElement | null>(null);
  const isImage = file.mimeType.startsWith('image/');

  const renderOriginal = useCallback(async () => {
    const canvas = originalRef.current;
    if (!canvas || !isImage) return;
    try {
      const full = await getFile(file.id);
      if (!full) return;
      if (typeof createImageBitmap !== 'function') return;
      const blob = new Blob([full.bytes.slice()], { type: full.mimeType });
      const bitmap = await createImageBitmap(blob);
      try {
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(bitmap, 0, 0);
      } finally {
        bitmap.close();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [file.id, getFile, isImage]);

  useEffect(() => {
    void renderOriginal();
    // Clear filtered canvas when file changes.
    const filtered = filteredRef.current;
    if (filtered) {
      const ctx = filtered.getContext('2d');
      ctx?.clearRect(0, 0, filtered.width, filtered.height);
    }
  }, [file.id, renderOriginal]);

  const onApply = useCallback(async () => {
    if (!isImage) {
      setError('Not an image file — nothing to filter.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await applyImageFilter(file.id, filter, { radius });
      if (!result) {
        setError('Filter returned no data.');
        return;
      }
      drawRgba(filteredRef.current, result);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }, [applyImageFilter, file.id, filter, isImage, radius]);

  return (
    <section className="file-viewer">
      <header>
        <h2>{file.name}</h2>
      </header>
      {isImage ? (
        <>
          <FilterControls
            filter={filter}
            radius={radius}
            onFilterChange={setFilter}
            onRadiusChange={setRadius}
            onApply={() => void onApply()}
            busy={busy}
          />
          <div className="viewer-canvases">
            <figure>
              <figcaption>Original</figcaption>
              <canvas ref={originalRef} data-testid="canvas-original" />
            </figure>
            <figure>
              <figcaption>Filtered</figcaption>
              <canvas ref={filteredRef} data-testid="canvas-filtered" />
            </figure>
          </div>
        </>
      ) : (
        <p>No preview available for this file type ({file.mimeType}).</p>
      )}
      {error && (
        <div className="alert alert--danger" role="alert">
          <strong>Filter failed</strong>
          <p>{error}</p>
        </div>
      )}
    </section>
  );
}

function drawRgba(canvas: HTMLCanvasElement | null, image: RGBAImage): void {
  if (!canvas) return;
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const imageData = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height);
  ctx.putImageData(imageData, 0, 0);
}
