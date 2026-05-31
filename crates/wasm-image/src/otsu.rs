//! Otsu binarization. Maximizes inter-class variance; alpha passthrough.

pub fn otsu_threshold(data: &[u8], width: usize, height: usize) -> Vec<u8> {
    let n = data.len();
    let pixel_count = width * height;

    let mut luma = vec![0u8; pixel_count];
    let mut hist = [0u32; 256];
    for (p, pixel) in data.chunks_exact(4).enumerate() {
        let r = f64::from(pixel[0]);
        let g = f64::from(pixel[1]);
        let b = f64::from(pixel[2]);
        let y = (0.299 * r + 0.587 * g + 0.114 * b).round() as u8;
        luma[p] = y;
        hist[y as usize] += 1;
    }

    let sum_total: f64 = (0..256).map(|i| i as f64 * f64::from(hist[i])).sum();
    let mut sum_b: f64 = 0.0;
    let mut w_b: u32 = 0;
    let mut max_var: f64 = -1.0;
    let mut threshold: u8 = 0;
    for t in 0..256_u32 {
        w_b += hist[t as usize];
        if w_b == 0 {
            continue;
        }
        let w_f = pixel_count as u32 - w_b;
        if w_f == 0 {
            break;
        }
        sum_b += f64::from(t) * f64::from(hist[t as usize]);
        let m_b = sum_b / f64::from(w_b);
        let m_f = (sum_total - sum_b) / f64::from(w_f);
        let diff = m_b - m_f;
        let between = f64::from(w_b) * f64::from(w_f) * diff * diff;
        if between > max_var {
            max_var = between;
            threshold = t as u8;
        }
    }

    let mut out = vec![0u8; n];
    for (p, pixel) in data.chunks_exact(4).enumerate() {
        let v = if luma[p] > threshold { 255 } else { 0 };
        out[p * 4] = v;
        out[p * 4 + 1] = v;
        out[p * 4 + 2] = v;
        out[p * 4 + 3] = pixel[3];
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bimodal_2x2() {
        let input = vec![
            100, 100, 100, 255, 150, 150, 150, 255, 100, 100, 100, 255, 150, 150, 150, 255,
        ];
        let out = otsu_threshold(&input, 2, 2);
        assert_eq!(
            out,
            vec![0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255, 255, 255, 255, 255]
        );
    }

    #[test]
    fn output_in_domain_zero_or_255() {
        let input: Vec<u8> = (0..16 * 16 * 4).map(|i| (i * 37 % 256) as u8).collect();
        let out = otsu_threshold(&input, 16, 16);
        for i in (0..out.len()).step_by(4) {
            assert!(out[i] == 0 || out[i] == 255);
            assert_eq!(out[i], out[i + 1]);
            assert_eq!(out[i], out[i + 2]);
        }
    }

    #[test]
    fn alpha_preserved() {
        let input = vec![50, 50, 50, 42, 200, 200, 200, 99];
        let out = otsu_threshold(&input, 2, 1);
        assert_eq!(out[3], 42);
        assert_eq!(out[7], 99);
    }
}
