import type { SortEngine } from './SortEngine';

const INSERTION_SORT_CUTOFF = 16;

export class JsSortEngine implements SortEngine {
  quicksort(input: Int32Array): Int32Array {
    const out = new Int32Array(input);
    if (out.length < 2) return out;
    qsort(out, 0, out.length - 1);
    return out;
  }

  mergesort(input: Int32Array): Int32Array {
    const n = input.length;
    if (n < 2) return new Int32Array(input);
    let a = new Int32Array(input);
    let b = new Int32Array(n);
    for (let width = 1; width < n; width *= 2) {
      for (let lo = 0; lo < n; lo += 2 * width) {
        const mid = Math.min(lo + width, n);
        const hi = Math.min(lo + 2 * width, n);
        merge(a, b, lo, mid, hi);
      }
      [a, b] = [b, a];
    }
    return a;
  }

  radixsort(input: Int32Array): Int32Array {
    const n = input.length;
    if (n < 2) return new Int32Array(input);
    // Sort the sign-flipped unsigned view so ordering matches signed order.
    let a = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      a[i] = input[i]! ^ 0x80000000;
    }
    let b = new Uint32Array(n);
    const count = new Uint32Array(256);
    for (let pass = 0; pass < 4; pass++) {
      const shift = pass * 8;
      count.fill(0);
      for (let i = 0; i < n; i++) {
        count[(a[i]! >>> shift) & 0xff]!++;
      }
      let sum = 0;
      for (let k = 0; k < 256; k++) {
        const c = count[k]!;
        count[k] = sum;
        sum += c;
      }
      for (let i = 0; i < n; i++) {
        const byte = (a[i]! >>> shift) & 0xff;
        const pos = count[byte]!;
        b[pos] = a[i]!;
        count[byte] = pos + 1;
      }
      [a, b] = [b, a];
    }
    const out = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      out[i] = a[i]! ^ 0x80000000;
    }
    return out;
  }
}

function qsort(a: Int32Array, loInit: number, hiInit: number): void {
  let lo = loInit;
  let hi = hiInit;
  while (lo < hi) {
    if (hi - lo < INSERTION_SORT_CUTOFF) {
      insertionSort(a, lo, hi);
      return;
    }
    const pivot = medianOfThree(a, lo, hi);
    let i = lo - 1;
    let j = hi + 1;
    for (;;) {
      do {
        i++;
      } while (a[i]! < pivot);
      do {
        j--;
      } while (a[j]! > pivot);
      if (i >= j) break;
      const tmp = a[i]!;
      a[i] = a[j]!;
      a[j] = tmp;
    }
    // Tail-recurse on the smaller side, iterate on the larger.
    if (j - lo < hi - j - 1) {
      qsort(a, lo, j);
      lo = j + 1;
    } else {
      qsort(a, j + 1, hi);
      hi = j;
    }
  }
}

function medianOfThree(a: Int32Array, lo: number, hi: number): number {
  const mid = (lo + hi) >>> 1;
  if (a[mid]! < a[lo]!) swap(a, lo, mid);
  if (a[hi]! < a[lo]!) swap(a, lo, hi);
  if (a[hi]! < a[mid]!) swap(a, mid, hi);
  return a[mid]!;
}

function swap(a: Int32Array, i: number, j: number): void {
  const tmp = a[i]!;
  a[i] = a[j]!;
  a[j] = tmp;
}

function insertionSort(a: Int32Array, lo: number, hi: number): void {
  for (let i = lo + 1; i <= hi; i++) {
    const v = a[i]!;
    let j = i - 1;
    while (j >= lo && a[j]! > v) {
      a[j + 1] = a[j]!;
      j--;
    }
    a[j + 1] = v;
  }
}

function merge(src: Int32Array, dst: Int32Array, lo: number, mid: number, hi: number): void {
  let i = lo;
  let j = mid;
  let k = lo;
  while (i < mid && j < hi) {
    // `<=` keeps the mergesort stable (tie → take from left half).
    if (src[i]! <= src[j]!) {
      dst[k++] = src[i++]!;
    } else {
      dst[k++] = src[j++]!;
    }
  }
  while (i < mid) dst[k++] = src[i++]!;
  while (j < hi) dst[k++] = src[j++]!;
}
