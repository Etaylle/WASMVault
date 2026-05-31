/// <reference lib="webworker" />

import { JsHashEngine } from '../engines/hash/JsHashEngine';
import type { ProgressEvent, WorkerMessage, WorkerResult } from '../experiment/BenchmarkRunner';
import {
  ensureWasmForConfig,
  executeConfig,
  generateInput,
} from '../experiment/realEngineDispatch';
import { assertWorkerScope, runOneConfig } from '../experiment/runOneConfig';
import { GcObserver } from '../instrumentation/GcObserver';

const hashEngine = new JsHashEngine();
const gcObserver = new GcObserver();

self.onmessage = async (event: MessageEvent<WorkerMessage>): Promise<void> => {
  const { config, adaptiveStopping } = event.data;
  try {
    await ensureWasmForConfig(config);
    const input = generateInput(config);
    const result: WorkerResult = await runOneConfig(config, {
      execute: () => executeConfig(config, input),
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      hash: (bytes) => hashEngine.sha256(bytes),
      onProgress: (event: ProgressEvent) => {
        self.postMessage({ type: 'progress', event });
      },
      gcObserver,
      assertWorkerScope,
      ...(adaptiveStopping ? { adaptiveStopping } : {}),
    });
    self.postMessage({ type: 'done', result });
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    const result: WorkerResult = {
      configId: config.id,
      runs: [],
      outputHash: '',
      outputBytes: new Uint8Array(0),
      status: 'error',
      error,
    };
    self.postMessage({ type: 'done', result });
  }
};
