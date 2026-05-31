//! LSD radix sort, base 256, 4 passes for 32-bit signed integers. Stable.
//! Sign bit is flipped before sorting so the unsigned-byte ordering matches
//! signed-integer order.

pub fn radixsort(input: &[i32]) -> Vec<i32> {
    let n = input.len();
    if n < 2 {
        return input.to_vec();
    }
    let mut a: Vec<u32> = input.iter().map(|&x| (x as u32) ^ 0x8000_0000).collect();
    let mut b = vec![0_u32; n];
    let mut count = [0_u32; 256];
    for pass in 0..4 {
        let shift = pass * 8;
        count.fill(0);
        for &v in &a {
            let byte = ((v >> shift) & 0xff) as usize;
            count[byte] += 1;
        }
        let mut sum: u32 = 0;
        for c in &mut count {
            let c_old = *c;
            *c = sum;
            sum += c_old;
        }
        for &v in &a {
            let byte = ((v >> shift) & 0xff) as usize;
            let pos = count[byte] as usize;
            b[pos] = v;
            count[byte] += 1;
        }
        std::mem::swap(&mut a, &mut b);
    }
    a.iter().map(|&v| (v ^ 0x8000_0000) as i32).collect()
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
        assert_eq!(radixsort(&[]), Vec::<i32>::new());
        assert_eq!(radixsort(&[42]), vec![42]);
    }

    #[test]
    fn handles_negatives() {
        let input = vec![-3, 2, -1, 0, 4, -5, i32::MIN, i32::MAX];
        assert_eq!(radixsort(&input), reference(&input));
    }

    #[test]
    fn random_sample() {
        let input: Vec<i32> = (0..500)
            .map(|i| ((i * 1103515245_u64 + 12345).wrapping_sub(0x8000_0000)) as i32)
            .collect();
        assert_eq!(radixsort(&input), reference(&input));
    }

    #[test]
    fn stable_equal_keys() {
        let keys = [3, 1, 2, 3, 1, 2, 1, 3, 2, 1];
        let input: Vec<i32> = keys
            .iter()
            .enumerate()
            .map(|(i, &k)| (k << 16) | i as i32)
            .collect();
        let sorted = radixsort(&input);
        for w in sorted.windows(2) {
            let k0 = (w[0] >> 16) & 0xffff;
            let k1 = (w[1] >> 16) & 0xffff;
            assert!(k0 <= k1);
            if k0 == k1 {
                assert!(w[0] & 0xffff < w[1] & 0xffff);
            }
        }
    }
}
