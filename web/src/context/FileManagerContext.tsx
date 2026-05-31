import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { ensureCryptoWasm, ensureImageWasm, ensureSortWasm } from '../engines/bootstrap';
import { JsHashEngine } from '../engines/hash/JsHashEngine';
import { JsImageEngine } from '../engines/image/JsImageEngine';
import { WasmHashEngine } from '../engines/hash/WasmHashEngine';
import { WasmImageEngine } from '../engines/image/WasmImageEngine';
import type { EngineKind } from '../experiment/TestMatrix';
import type { TelemetrySink } from '../telemetry/telemetryService';
import type { FilesRepository } from '../persistence/FilesRepository';
import type { StoredFile, StoredFileMetadata } from '../persistence/filesSchemas';
import {
  browserImageDecoder,
  FileService,
  type FileSortKey,
  type FilterParams,
  type ImageDecoder,
  type ImageFilterName,
  type SortDirection,
  type UploadResult,
} from '../services/FileService';
import type { RGBAImage } from '../engines/image/ImageEngine';

/**
 * State + actions for the file-manager view. Exposes the current engine
 * (JS vs. Wasm), the cached file list, and the service calls (`upload`,
 * `deleteFile`, `applyImageFilter`, etc.) that route to whichever engine the
 * user has selected. `setEngine('wasm')` lazily boots the Wasm modules;
 * `isWasmInitializing` lets the UI show a spinner during that cold start.
 */
export interface FileManagerContextValue {
  readonly engine: EngineKind;
  readonly setEngine: (engine: EngineKind) => Promise<void>;
  readonly isWasmInitializing: boolean;
  readonly files: readonly StoredFileMetadata[];
  readonly refresh: () => Promise<void>;
  readonly upload: (file: File) => Promise<UploadResult>;
  readonly deleteFile: (id: string) => Promise<void>;
  readonly getFile: (id: string) => Promise<StoredFile | null>;
  readonly applyImageFilter: (
    id: string,
    filter: ImageFilterName,
    params: FilterParams,
  ) => Promise<RGBAImage | null>;
  readonly sortFiles: (
    files: readonly StoredFileMetadata[],
    key: FileSortKey,
    direction: SortDirection,
  ) => StoredFileMetadata[];
}

const FileManagerContext = createContext<FileManagerContextValue | null>(null);

interface FileManagerProviderProps {
  readonly children: ReactNode;
  readonly repo: FilesRepository;
  readonly decodeImage?: ImageDecoder;
  readonly initialEngine?: EngineKind;
  /**
   * Optional hook for tests — if provided, replaces `ensureXxxWasm` gate
   * (so tests don't need real Wasm init).
   */
  readonly ensureWasm?: () => Promise<void>;
  /** Phase 13 — sink for opt-in naturalistic telemetry. `null` disables recording. */
  readonly telemetrySink?: TelemetrySink | null;
}

/**
 * Top-level provider for the file-manager route. Holds one `FileService` per
 * engine (they share the same repository + image decoder) and flips the
 * active one when `setEngine(...)` is called. The provider does not boot
 * Wasm at mount — it waits until the user actually switches to Wasm.
 */
export function FileManagerProvider({
  children,
  repo,
  decodeImage = browserImageDecoder,
  initialEngine = 'js',
  ensureWasm,
  telemetrySink = null,
}: FileManagerProviderProps) {
  const [engine, setEngineState] = useState<EngineKind>(initialEngine);
  const [isWasmInitializing, setIsWasmInitializing] = useState(false);
  const [files, setFiles] = useState<readonly StoredFileMetadata[]>([]);

  const services = useMemo(() => {
    const jsService = new FileService({
      repo,
      hashEngine: new JsHashEngine(),
      imageEngine: new JsImageEngine(),
      decodeImage,
      engine: 'js',
      ...(telemetrySink ? { telemetry: telemetrySink } : {}),
    });
    const wasmService = new FileService({
      repo,
      hashEngine: new WasmHashEngine(),
      imageEngine: new WasmImageEngine(),
      decodeImage,
      engine: 'wasm',
      ...(telemetrySink ? { telemetry: telemetrySink } : {}),
    });
    return { js: jsService, wasm: wasmService };
  }, [repo, decodeImage, telemetrySink]);

  const activeService = engine === 'wasm' ? services.wasm : services.js;

  const refresh = useCallback(async () => {
    setFiles(await activeService.listFiles());
  }, [activeService]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const setEngine = useCallback(
    async (next: EngineKind) => {
      if (next === 'wasm') {
        setIsWasmInitializing(true);
        try {
          if (ensureWasm) {
            await ensureWasm();
          } else {
            await Promise.all([ensureImageWasm(), ensureCryptoWasm(), ensureSortWasm()]);
          }
        } finally {
          setIsWasmInitializing(false);
        }
      }
      setEngineState(next);
    },
    [ensureWasm],
  );

  const upload = useCallback(
    async (file: File) => {
      const result = await activeService.uploadFile(file);
      await refresh();
      return result;
    },
    [activeService, refresh],
  );

  const deleteFile = useCallback(
    async (id: string) => {
      await activeService.deleteFile(id);
      await refresh();
    },
    [activeService, refresh],
  );

  const getFile = useCallback((id: string) => activeService.getFile(id), [activeService]);

  const applyImageFilter = useCallback(
    (id: string, filter: ImageFilterName, params: FilterParams) =>
      activeService.applyImageFilter(id, filter, params),
    [activeService],
  );

  const sortFiles = useCallback(
    (source: readonly StoredFileMetadata[], key: FileSortKey, direction: SortDirection) =>
      activeService.sortFiles(source, key, direction),
    [activeService],
  );

  const value = useMemo<FileManagerContextValue>(
    () => ({
      engine,
      setEngine,
      isWasmInitializing,
      files,
      refresh,
      upload,
      deleteFile,
      getFile,
      applyImageFilter,
      sortFiles,
    }),
    [
      engine,
      setEngine,
      isWasmInitializing,
      files,
      refresh,
      upload,
      deleteFile,
      getFile,
      applyImageFilter,
      sortFiles,
    ],
  );

  return <FileManagerContext.Provider value={value}>{children}</FileManagerContext.Provider>;
}

/**
 * Consume the file-manager context. Throws if called outside a
 * `<FileManagerProvider>` — that's a programming error, not a runtime case.
 */
export function useFileManager(): FileManagerContextValue {
  const value = useContext(FileManagerContext);
  if (!value) {
    throw new Error('useFileManager() must be used inside a <FileManagerProvider>');
  }
  return value;
}
