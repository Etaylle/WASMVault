mod blake3;
mod sha256;
mod sha512;

use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn sha256(input: &[u8]) -> Vec<u8> {
    sha256::hash(input).to_vec()
}

#[wasm_bindgen]
pub fn sha512(input: &[u8]) -> Vec<u8> {
    sha512::hash(input).to_vec()
}

#[wasm_bindgen]
pub fn blake3(input: &[u8]) -> Vec<u8> {
    blake3::hash(input).to_vec()
}

#[wasm_bindgen]
pub struct WasmSha256 {
    inner: sha256::Hasher,
}

#[wasm_bindgen]
impl WasmSha256 {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        Self {
            inner: sha256::Hasher::new(),
        }
    }

    pub fn update(&mut self, chunk: &[u8]) {
        self.inner.update(chunk);
    }

    pub fn finalize(self) -> Vec<u8> {
        self.inner.finalize().to_vec()
    }
}

impl Default for WasmSha256 {
    fn default() -> Self {
        Self::new()
    }
}

#[wasm_bindgen]
pub struct WasmSha512 {
    inner: sha512::Hasher,
}

#[wasm_bindgen]
impl WasmSha512 {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        Self {
            inner: sha512::Hasher::new(),
        }
    }

    pub fn update(&mut self, chunk: &[u8]) {
        self.inner.update(chunk);
    }

    pub fn finalize(self) -> Vec<u8> {
        self.inner.finalize().to_vec()
    }
}

impl Default for WasmSha512 {
    fn default() -> Self {
        Self::new()
    }
}

#[wasm_bindgen]
pub struct WasmBlake3 {
    inner: blake3::Hasher,
}

#[wasm_bindgen]
impl WasmBlake3 {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        Self {
            inner: blake3::Hasher::new(),
        }
    }

    pub fn update(&mut self, chunk: &[u8]) {
        self.inner.update(chunk);
    }

    pub fn finalize(self) -> Vec<u8> {
        self.inner.finalize().to_vec()
    }
}

impl Default for WasmBlake3 {
    fn default() -> Self {
        Self::new()
    }
}
