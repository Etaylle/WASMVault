mod gaussian_blur;
mod grayscale;
mod otsu;

use wasm_bindgen::prelude::*;
use wasm_bindgen::Clamped;

fn validate_rgba(data: &[u8], width: u32, height: u32) -> Result<(), JsError> {
    let expected = (width as usize)
        .checked_mul(height as usize)
        .and_then(|p| p.checked_mul(4));
    match expected {
        Some(e) if data.len() == e => Ok(()),
        Some(e) => Err(JsError::new(&format!(
            "data length {} does not match width*height*4 = {e}",
            data.len()
        ))),
        None => Err(JsError::new("width * height * 4 overflows usize")),
    }
}

#[wasm_bindgen]
pub fn grayscale(
    data: Clamped<Vec<u8>>,
    width: u32,
    height: u32,
) -> Result<Clamped<Vec<u8>>, JsError> {
    validate_rgba(&data, width, height)?;
    Ok(Clamped(grayscale::grayscale(
        &data,
        width as usize,
        height as usize,
    )))
}

#[wasm_bindgen]
pub fn gaussian_blur(
    data: Clamped<Vec<u8>>,
    width: u32,
    height: u32,
    radius: u32,
) -> Result<Clamped<Vec<u8>>, JsError> {
    validate_rgba(&data, width, height)?;
    if !matches!(radius, 3 | 7 | 15 | 31) {
        return Err(JsError::new(&format!(
            "radius must be 3, 7, 15, or 31; got {radius}"
        )));
    }
    Ok(Clamped(gaussian_blur::gaussian_blur(
        &data,
        width as usize,
        height as usize,
        radius as usize,
    )))
}

#[wasm_bindgen]
pub fn otsu_threshold(
    data: Clamped<Vec<u8>>,
    width: u32,
    height: u32,
) -> Result<Clamped<Vec<u8>>, JsError> {
    validate_rgba(&data, width, height)?;
    Ok(Clamped(otsu::otsu_threshold(
        &data,
        width as usize,
        height as usize,
    )))
}
