import BenchmarkWorker from '../workers/benchmark.worker.ts?worker';

import type {
  BenchmarkRunner,
  ProgressCallback,
  ProgressEvent,
  WorkerMessage,
  WorkerResult,
} from './BenchmarkRunner';

type WorkerOutMessage =
  | { readonly type: 'progress'; readonly event: ProgressEvent }
  | { readonly type: 'done'; readonly result: WorkerResult };

/**
 * Spawns a fresh Web Worker per benchmark run. The worker is terminated as
 * soon as the run completes, which gives each `TestConfig` a clean isolated
 * JS + Wasm heap (CLAUDE.md §Worker isolation).
 *
 * Not imported by Vitest tests — jsdom has no real Worker. Tests use
 * `InlineWorkerRunner` instead.
 */
export class RealWorkerRunner implements BenchmarkRunner {
  private readonly worker: Worker;

  constructor() {
    this.worker = new BenchmarkWorker();
  }

  run(message: WorkerMessage, onProgress?: ProgressCallback): Promise<WorkerResult> {
    return new Promise((resolve, reject) => {
      this.worker.onmessage = (e: MessageEvent<WorkerOutMessage>) => {
        const data = e.data;
        if (data.type === 'progress') {
          onProgress?.(data.event);
        } else if (data.type === 'done') {
          resolve(data.result);
        }
      };
      this.worker.onerror = (e: ErrorEvent) => {
        reject(new Error(e.message || 'benchmark worker error'));
      };
      this.worker.postMessage(message);
    });
  }

  terminate(): void {
    this.worker.terminate();
  }
}
