/**
 * Int32 sorting engine. Every method returns a *new* `Int32Array` of the same
 * length as the input and must NOT mutate the input. Both JS and Wasm pay the
 * allocation cost so the comparison is fair (CLAUDE.md §Sorting).
 */
export interface SortEngine {
  /** Quicksort with median-of-three pivot selection. Not stable. */
  quicksort(input: Int32Array): Int32Array;

  /** Bottom-up iterative mergesort. Stable. O(n) auxiliary space. */
  mergesort(input: Int32Array): Int32Array;

  /** LSD radix sort, base 256, 4 passes for 32-bit signed integers. Stable. */
  radixsort(input: Int32Array): Int32Array;
}
