import { useCallback, useRef, useState, type DragEvent } from 'react';

import { useFileManager } from '../../context/FileManagerContext';

export function UploadZone() {
  const { upload } = useFileManager();
  const [error, setError] = useState<string | null>(null);
  const [duplicateName, setDuplicateName] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleFiles = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      setError(null);
      setDuplicateName(null);
      setIsUploading(true);
      try {
        for (const file of Array.from(files)) {
          const result = await upload(file);
          if (result.wasDuplicate) {
            setDuplicateName(file.name);
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setIsUploading(false);
      }
    },
    [upload],
  );

  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };
  const onDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };
  const onDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    await handleFiles(e.dataTransfer.files);
  };

  return (
    <div
      className={`upload-zone ${isDragging ? 'dragging' : ''}`}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={(e) => void onDrop(e)}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        data-testid="file-input"
        onChange={(e) => void handleFiles(e.target.files)}
        disabled={isUploading}
      />
      <p>Drag files here or click to select.</p>
      {isUploading && <p role="status">Uploading…</p>}
      {duplicateName && (
        <p role="alert" className="warning">
          Duplicate detected: <strong>{duplicateName}</strong> was not re-saved (identical bytes).
        </p>
      )}
      {error && (
        <p role="alert" className="error">
          Upload failed: {error}
        </p>
      )}
    </div>
  );
}
