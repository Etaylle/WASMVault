//! BT.601 luma conversion. f64 arithmetic matches the JS reference bit-for-bit.

pub fn grayscale(data: &[u8], width: usize, height: usize) -> Vec<u8> {
    let n = width * height * 4;
    let mut out = vec![0u8; n];
    for i in (0..n).step_by(4) {
        let r = f64::from(data[i]);
        let g = f64::from(data[i + 1]);
        let b = f64::from(data[i + 2]);
        let y = (0.299 * r + 0.587 * g + 0.114 * b).round() as u8;
        out[i] = y;
        out[i + 1] = y;
        out[i + 2] = y;
        out[i + 3] = data[i + 3];
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn single_pixel_round_half_up() {
        // Y = round(0.299*100 + 0.587*150 + 0.114*200) = round(140.75) = 141
        let out = grayscale(&[100, 150, 200, 255], 1, 1);
        assert_eq!(out, vec![141, 141, 141, 255]);
    }

    #[test]
    fn primaries_match_bt601() {
        // Red
        assert_eq!(grayscale(&[255, 0, 0, 255], 1, 1), vec![76, 76, 76, 255]);
        // Green
        assert_eq!(grayscale(&[0, 255, 0, 255], 1, 1), vec![150, 150, 150, 255]);
        // Blue
        assert_eq!(grayscale(&[0, 0, 255, 255], 1, 1), vec![29, 29, 29, 255]);
    }

    #[test]
    fn alpha_preserved() {
        let input = vec![50, 100, 150, 42, 200, 100, 50, 99];
        let out = grayscale(&input, 2, 1);
        assert_eq!(out[3], 42);
        assert_eq!(out[7], 99);
    }

    #[test]
    fn output_is_r_eq_g_eq_b() {
        let input = vec![10, 20, 30, 255, 200, 100, 50, 255];
        let out = grayscale(&input, 2, 1);
        assert_eq!(out[0], out[1]);
        assert_eq!(out[1], out[2]);
        assert_eq!(out[4], out[5]);
        assert_eq!(out[5], out[6]);
    }
}
