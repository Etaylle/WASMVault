/**
 * Test double for an algorithm engine. Busy-loops for `sleepMs` to simulate
 * compute time and allocates `allocBytes` of scratch to simulate memory
 * pressure. Busy-wait (not `setTimeout`) because tests mock the scheduler
 * and we want wall-clock semantics.
 */
export interface FakeEngineBehavior<I, O> {
  readonly sleepMs: number;
  readonly allocBytes?: number;
  readonly output: (input: I) => O;
}

export class FakeEngine<I, O> {
  constructor(private readonly behavior: FakeEngineBehavior<I, O>) {}

  run(input: I): O {
    const allocBytes = this.behavior.allocBytes ?? 0;
    const scratch = allocBytes > 0 ? new Uint8Array(allocBytes) : null;
    if (scratch) scratch[0] = 1; // force allocation to not be optimized away
    const start = performance.now();
    while (performance.now() - start < this.behavior.sleepMs) {
      // spin until the target elapsed time has passed
    }
    return this.behavior.output(input);
  }
}
