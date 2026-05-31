//! Bottom-up iterative mergesort. Stable. O(n) auxiliary space.

pub fn mergesort(input: &[i32]) -> Vec<i32> {
    let n = input.len();
    if n < 2 {
        return input.to_vec();
    }
    let mut a = input.to_vec();
    let mut b = vec![0_i32; n];
    let mut width = 1_usize;
    while width < n {
        let mut lo = 0;
        while lo < n {
            let mid = (lo + width).min(n);
            let hi = (lo + 2 * width).min(n);
            merge(&a, &mut b, lo, mid, hi);
            lo += 2 * width;
        }
        std::mem::swap(&mut a, &mut b);
        width *= 2;
    }
    a
}

fn merge(src: &[i32], dst: &mut [i32], lo: usize, mid: usize, hi: usize) {
    let mut i = lo;
    let mut j = mid;
    let mut k = lo;
    while i < mid && j < hi {
        // `<=` keeps the sort stable — ties prefer the left half.
        if src[i] <= src[j] {
            dst[k] = src[i];
            i += 1;
        } else {
            dst[k] = src[j];
            j += 1;
        }
        k += 1;
    }
    while i < mid {
        dst[k] = src[i];
        i += 1;
        k += 1;
    }
    while j < hi {
        dst[k] = src[j];
        j += 1;
        k += 1;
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
    fn empty_and_single() {
        assert_eq!(mergesort(&[]), Vec::<i32>::new());
        assert_eq!(mergesort(&[42]), vec![42]);
    }

    #[test]
    fn odd_length() {
        let input: Vec<i32> = vec![5, 1, 4, 2, 3, 9, 7];
        assert_eq!(mergesort(&input), reference(&input));
    }

    #[test]
    fn already_sorted() {
        let input: Vec<i32> = (0..256).collect();
        assert_eq!(mergesort(&input), input);
    }

    #[test]
    fn reverse_sorted() {
        let input: Vec<i32> = (0..256).rev().collect();
        assert_eq!(mergesort(&input), reference(&input));
    }

    #[test]
    fn stable_preserves_equal_key_order() {
        // Encode (key, idx) as (key << 16) | idx so sort orders primarily by key
        // and ties must preserve idx order.
        let keys = [3, 1, 2, 3, 1, 2, 1, 3, 2, 1];
        let input: Vec<i32> = keys
            .iter()
            .enumerate()
            .map(|(i, &k)| (k << 16) | i as i32)
            .collect();
        let sorted = mergesort(&input);
        for w in sorted.windows(2) {
            let k0 = (w[0] >> 16) & 0xffff;
            let k1 = (w[1] >> 16) & 0xffff;
            assert!(k0 <= k1, "keys out of order: {w:?}");
            if k0 == k1 {
                assert!(w[0] & 0xffff < w[1] & 0xffff, "stability broken: {w:?}");
            }
        }
    }

    #[test]
    fn boundary_values() {
        let input = vec![i32::MAX, i32::MIN, 0, -1, 1];
        assert_eq!(mergesort(&input), reference(&input));
    }
}
