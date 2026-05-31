//! Separable Gaussian blur. σ = radius / 2. Clamp-to-edge boundary.

pub fn gaussian_blur(data: &[u8], width: usize, height: usize, radius: usize) -> Vec<u8> {
    let sigma = radius as f64 / 2.0;
    let kernel = build_kernel(radius, sigma);
    let mut temp = vec![0u8; data.len()];
    let mut out = vec![0u8; data.len()];
    convolve_horizontal(data, &mut temp, width, height, &kernel, radius);
    convolve_vertical(&temp, &mut out, width, height, &kernel, radius);
    out
}

fn build_kernel(radius: usize, sigma: f64) -> Vec<f64> {
    let size = radius * 2 + 1;
    let two_sigma_sq = 2.0 * sigma * sigma;
    let mut kernel: Vec<f64> = (0..size)
        .map(|i| {
            let x = i as f64 - radius as f64;
            (-(x * x) / two_sigma_sq).exp()
        })
        .collect();
    let sum: f64 = kernel.iter().sum();
    for k in &mut kernel {
        *k /= sum;
    }
    kernel
}

fn convolve_horizontal(
    src: &[u8],
    dst: &mut [u8],
    width: usize,
    height: usize,
    kernel: &[f64],
    radius: usize,
) {
    for y in 0..height {
        let row_start = y * width * 4;
        for x in 0..width {
            let mut r = 0.0_f64;
            let mut g = 0.0_f64;
            let mut b = 0.0_f64;
            for (k, &w) in kernel.iter().enumerate() {
                let sx = clamp_edge(x as isize + k as isize - radius as isize, width);
                let off = row_start + sx * 4;
                r += w * f64::from(src[off]);
                g += w * f64::from(src[off + 1]);
                b += w * f64::from(src[off + 2]);
            }
            let off = row_start + x * 4;
            dst[off] = r.round() as u8;
            dst[off + 1] = g.round() as u8;
            dst[off + 2] = b.round() as u8;
            dst[off + 3] = src[off + 3];
        }
    }
}

fn convolve_vertical(
    src: &[u8],
    dst: &mut [u8],
    width: usize,
    height: usize,
    kernel: &[f64],
    radius: usize,
) {
    for x in 0..width {
        for y in 0..height {
            let mut r = 0.0_f64;
            let mut g = 0.0_f64;
            let mut b = 0.0_f64;
            for (k, &w) in kernel.iter().enumerate() {
                let sy = clamp_edge(y as isize + k as isize - radius as isize, height);
                let off = (sy * width + x) * 4;
                r += w * f64::from(src[off]);
                g += w * f64::from(src[off + 1]);
                b += w * f64::from(src[off + 2]);
            }
            let off = (y * width + x) * 4;
            dst[off] = r.round() as u8;
            dst[off + 1] = g.round() as u8;
            dst[off + 2] = b.round() as u8;
            dst[off + 3] = src[off + 3];
        }
    }
}

fn clamp_edge(i: isize, dim: usize) -> usize {
    if i < 0 {
        0
    } else if i >= dim as isize {
        dim - 1
    } else {
        i as usize
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn uniform_in_uniform_out() {
        let mut input = Vec::new();
        for _ in 0..16 {
            input.extend_from_slice(&[100, 150, 200, 255]);
        }
        for radius in [3, 7, 15, 31] {
            let out = gaussian_blur(&input, 4, 4, radius);
            for i in (0..out.len()).step_by(4) {
                assert_eq!(out[i], 100, "radius={radius}, off={i}");
                assert_eq!(out[i + 1], 150);
                assert_eq!(out[i + 2], 200);
                assert_eq!(out[i + 3], 255);
            }
        }
    }

    #[test]
    fn output_dimensions_preserved() {
        let input = vec![0u8; 16 * 12 * 4];
        let out = gaussian_blur(&input, 16, 12, 7);
        assert_eq!(out.len(), input.len());
    }

    #[test]
    fn kernel_sums_to_one() {
        let k = build_kernel(3, 1.5);
        let sum: f64 = k.iter().sum();
        assert!((sum - 1.0).abs() < 1e-9, "sum={sum}");
    }
}
