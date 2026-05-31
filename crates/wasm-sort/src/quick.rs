//! Quicksort with median-of-three pivot selection + small-range insertion sort.
//! Not stable. Returns a new `Vec`; the input is never mutated.

const INSERTION_SORT_CUTOFF: usize = 16;

pub fn quicksort(input: &[i32]) -> Vec<i32> {
    let mut out = input.to_vec();
    let n = out.len();
    if n >= 2 {
        qsort(&mut out, 0, n - 1);
    }
    out
}

fn qsort(a: &mut [i32], mut lo: usize, mut hi: usize) {
    while lo < hi {
        if hi - lo < INSERTION_SORT_CUTOFF {
            insertion_sort(a, lo, hi);
            return;
        }
        let j = hoare_partition(a, lo, hi);
        // Recurse on smaller partition, iterate on larger (bounds stack depth).
        if j - lo < hi - j {
            qsort(a, lo, j);
            lo = j + 1;
        } else {
            qsort(a, j + 1, hi);
            hi = j;
        }
    }
}

fn hoare_partition(a: &mut [i32], lo: usize, hi: usize) -> usize {
    let pivot = median_of_three(a, lo, hi);
    let mut i: isize = lo as isize - 1;
    let mut j: isize = hi as isize + 1;
    loop {
        loop {
            i += 1;
            if a[i as usize] >= pivot {
                break;
            }
        }
        loop {
            j -= 1;
            if a[j as usize] <= pivot {
                break;
            }
        }
        if i >= j {
            return j as usize;
        }
        a.swap(i as usize, j as usize);
    }
}

fn median_of_three(a: &mut [i32], lo: usize, hi: usize) -> i32 {
    let mid = lo + (hi - lo) / 2;
    if a[mid] < a[lo] {
        a.swap(lo, mid);
    }
    if a[hi] < a[lo] {
        a.swap(lo, hi);
    }
    if a[hi] < a[mid] {
        a.swap(mid, hi);
    }
    a[mid]
}

fn insertion_sort(a: &mut [i32], lo: usize, hi: usize) {
    for i in (lo + 1)..=hi {
        let v = a[i];
        let mut j = i;
        while j > lo && a[j - 1] > v {
            a[j] = a[j - 1];
            j -= 1;
        }
        a[j] = v;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn reference(input: &[i32]) -> Vec<i32> {
        let mut v = input.to_vec();
        v.sort();
        v
    }

    #[test]
    fn empty() {
        assert_eq!(quicksort(&[]), Vec::<i32>::new());
    }

    #[test]
    fn single() {
        assert_eq!(quicksort(&[42]), vec![42]);
    }

    #[test]
    fn random_sample() {
        let input: Vec<i32> = (0_u64..500)
            .map(|i| ((i * 1_103_515_245 + 12_345) & 0x7fff_ffff) as i32)
            .collect();
        assert_eq!(quicksort(&input), reference(&input));
    }

    #[test]
    fn all_equal() {
        let input = vec![42_i32; 300];
        assert_eq!(quicksort(&input), input);
    }

    #[test]
    fn already_sorted() {
        let input: Vec<i32> = (0..256).collect();
        assert_eq!(quicksort(&input), input);
    }

    #[test]
    fn reverse_sorted() {
        let input: Vec<i32> = (0..256).rev().collect();
        assert_eq!(quicksort(&input), reference(&input));
    }

    #[test]
    fn boundary_values() {
        let input = vec![i32::MAX, i32::MIN, 0, -1, 1, i32::MAX, i32::MIN];
        assert_eq!(quicksort(&input), reference(&input));
    }

    #[test]
    fn does_not_mutate_input() {
        let input = vec![5, 1, 4, 2, 3];
        let snapshot = input.clone();
        quicksort(&input);
        assert_eq!(input, snapshot);
    }
}
