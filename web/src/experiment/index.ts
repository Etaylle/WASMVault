export {
  deriveSeed,
  generateMatrix,
  type Category,
  type EngineKind,
  type Iterations,
  type MatrixEntry,
  type MatrixParams,
  type TestConfig,
} from './TestMatrix';
export { bootstrapCi95, percentile, summarize, type Stats } from './Statistics';
export { flagIqrOutliers } from './OutlierDetection';
export {
  type BenchmarkRunner,
  type MeasurementRecord,
  type RunStatus,
  type RunnerFactory,
  type WorkerMessage,
  type WorkerResult,
} from './BenchmarkRunner';
export { runOneConfig, type RunOneConfigDeps } from './runOneConfig';
export { InlineWorkerRunner } from './InlineWorkerRunner';
export {
  ExperimentController,
  type ConfigResult,
  type ConfigStats,
  type ExperimentResults,
  type ParityStatus,
} from './ExperimentController';
