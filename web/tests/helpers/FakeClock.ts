import { vi } from 'vitest';

/**
 * Replaces `performance.now()` with a function that returns the given values
 * in order (the last value is repeated if the test asks for more reads).
 * Returns a disposer; call it in `afterEach` to restore the real clock.
 */
export function installFakeClock(values: readonly number[]): () => void {
  if (values.length === 0) {
    throw new Error('installFakeClock: at least one value required');
  }
  let idx = 0;
  const spy = vi.spyOn(performance, 'now').mockImplementation(() => {
    const v = values[idx] ?? values[values.length - 1]!;
    idx++;
    return v;
  });
  return () => {
    spy.mockRestore();
  };
}
