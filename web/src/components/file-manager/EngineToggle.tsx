import { useFileManager } from '../../context/FileManagerContext';

export function EngineToggle() {
  const { engine, setEngine, isWasmInitializing } = useFileManager();
  return (
    <fieldset className="engine-toggle" aria-busy={isWasmInitializing}>
      <legend>Engine</legend>
      <label>
        <input
          type="radio"
          name="engine"
          value="js"
          checked={engine === 'js'}
          onChange={() => void setEngine('js')}
          disabled={isWasmInitializing}
        />
        JavaScript
      </label>
      <label>
        <input
          type="radio"
          name="engine"
          value="wasm"
          checked={engine === 'wasm'}
          onChange={() => void setEngine('wasm')}
          disabled={isWasmInitializing}
        />
        WebAssembly
      </label>
      {isWasmInitializing && <span role="status">Loading Wasm…</span>}
    </fieldset>
  );
}
