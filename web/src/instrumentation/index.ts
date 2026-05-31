export { isCrossOriginIsolated, COI_WARNING_TITLE, COI_WARNING_BODY } from './coi';
export { MemoryProbe, type HeapReading } from './MemoryProbe';
export { measureTimerResolutionNs, type TimerCalibrationOptions } from './TimerCalibration';
export {
  ContentionProbe,
  type ContentionProbeOptions,
  type ContentionReading,
} from './ContentionProbe';
export { GcObserver, isGcObserverAvailable } from './GcObserver';
export { PhaseTimer } from './PhaseTimer';
export {
  measureWithPhases,
  type MeasuredRun,
  type PhaseTimings,
  type PhasedOp,
  type UnphasedOp,
} from './Instrumentation';
export type {
  CryptoWasmModule,
  ImageWasmModule,
  ResultTuple,
  SortWasmModule,
  VecTuple,
} from './WasmModuleHandle';
