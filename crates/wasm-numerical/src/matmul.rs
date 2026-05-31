/// Textbook `ijk`-order dense matrix multiplication for square
/// `n`×`n` `f64` matrices in row-major layout. No cache tiling, no
/// SIMD annotations — the thesis measures naïve code quality.
pub fn matrix_multiply(a: &[f64], b: &[f64], n: usize) -> Vec<f64> {
    let expected = n * n;
    assert_eq!(a.len(), expected, "a.len() must equal n*n");
    assert_eq!(b.len(), expected, "b.len() must equal n*n");
    let mut c = vec![0.0f64; expected];
    for i in 0..n {
        for j in 0..n {
            let mut sum = 0.0f64;
            for k in 0..n {
                sum += a[i * n + k] * b[k * n + j];
            }
            c[i * n + j] = sum;
        }
    }
    c
}

#[cfg(test)]
mod tests {
    use super::*;

    fn identity(n: usize) -> Vec<f64> {
        let mut m = vec![0.0f64; n * n];
        for i in 0..n {
            m[i * n + i] = 1.0;
        }
        m
    }

    #[test]
    fn identity_times_anything_is_anything() {
        let n = 4;
        let a: Vec<f64> = (0..n * n).map(|x| x as f64 * 0.5 - 3.0).collect();
        let id = identity(n);
        let out = matrix_multiply(&id, &a, n);
        assert_eq!(out, a);
    }

    #[test]
    fn zeros_times_anything_is_zero() {
        let n = 3;
        let zeros = vec![0.0f64; n * n];
        let a: Vec<f64> = (0..n * n).map(|x| x as f64).collect();
        let out = matrix_multiply(&zeros, &a, n);
        for v in out {
            assert_eq!(v, 0.0);
        }
    }

    #[test]
    fn two_by_two_known_product() {
        // [[1, 2], [3, 4]] * [[5, 6], [7, 8]] = [[19, 22], [43, 50]]
        let a = vec![1.0, 2.0, 3.0, 4.0];
        let b = vec![5.0, 6.0, 7.0, 8.0];
        let out = matrix_multiply(&a, &b, 2);
        assert_eq!(out, vec![19.0, 22.0, 43.0, 50.0]);
    }

    #[test]
    fn three_by_three_known_product() {
        // [[1,2,3],[4,5,6],[7,8,9]] squared = known textbook result.
        let a = vec![1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0];
        let out = matrix_multiply(&a, &a, 3);
        assert_eq!(
            out,
            vec![30.0, 36.0, 42.0, 66.0, 81.0, 96.0, 102.0, 126.0, 150.0]
        );
    }

    #[test]
    fn rotation_times_transpose_is_identity() {
        // 2D rotation by θ then by -θ returns the identity (±fp noise).
        let theta: f64 = 0.7;
        let c = theta.cos();
        let s = theta.sin();
        let rot = vec![c, -s, s, c];
        let rot_t = vec![c, s, -s, c];
        let out = matrix_multiply(&rot, &rot_t, 2);
        let eps = 1e-15_f64;
        assert!((out[0] - 1.0).abs() < eps);
        assert!(out[1].abs() < eps);
        assert!(out[2].abs() < eps);
        assert!((out[3] - 1.0).abs() < eps);
    }

    #[test]
    #[should_panic(expected = "a.len()")]
    fn panics_on_wrong_a_length() {
        matrix_multiply(&vec![1.0, 2.0, 3.0], &vec![0.0; 4], 2);
    }

    #[test]
    #[should_panic(expected = "b.len()")]
    fn panics_on_wrong_b_length() {
        matrix_multiply(&vec![0.0; 4], &vec![1.0, 2.0, 3.0], 2);
    }
}
