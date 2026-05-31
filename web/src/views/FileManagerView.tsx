import { useMemo, useState } from 'react';

import { EngineToggle } from '../components/file-manager/EngineToggle';
import { FileGrid } from '../components/file-manager/FileGrid';
import { FileViewer } from '../components/file-manager/FileViewer';
import { SortControls } from '../components/file-manager/SortControls';
import { TelemetryToggle } from '../components/file-manager/TelemetryToggle';
import { UploadZone } from '../components/file-manager/UploadZone';
import { RouteHint } from '../components/RouteHint';
import { TopBar } from '../components/TopBar';
import { useFileManager } from '../context/FileManagerContext';
import type { FileSortKey, SortDirection } from '../services/FileService';

export function FileManagerView() {
  const { files, deleteFile, sortFiles } = useFileManager();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<FileSortKey>('uploadedAt');
  const [direction, setDirection] = useState<SortDirection>('desc');

  const sortedFiles = useMemo(
    () => sortFiles(files, sortKey, direction),
    [files, sortKey, direction, sortFiles],
  );
  const selected = sortedFiles.find((f) => f.id === selectedId) ?? null;

  return (
    <div className="file-manager-view">
      <TopBar title="WasmVault · Files">
        <EngineToggle />
        <TelemetryToggle />
      </TopBar>
      <main id="main-content" tabIndex={-1}>
        <RouteHint id="files">
          <strong>File manager.</strong> Drop files into the zone below — each file is hashed on
          upload so duplicates are caught automatically. Switch the top-bar engine toggle between JS
          and Wasm to compare behaviour on real data; the active engine applies to every hash, sort,
          and image filter here.
        </RouteHint>
        <UploadZone />
        <SortControls
          sortKey={sortKey}
          direction={direction}
          onChange={(k, d) => {
            setSortKey(k);
            setDirection(d);
          }}
        />
        <FileGrid
          files={sortedFiles}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onDelete={(id) => {
            if (selectedId === id) setSelectedId(null);
            void deleteFile(id);
          }}
        />
        {selected && <FileViewer file={selected} />}
      </main>
    </div>
  );
}
