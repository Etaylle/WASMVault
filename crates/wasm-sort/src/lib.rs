mod merge;
mod quick;
mod radix;

use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn quicksort(input: Vec<i32>) -> Vec<i32> {
    quick::quicksort(&input)
}

#[wasm_bindgen]
pub fn mergesort(input: Vec<i32>) -> Vec<i32> {
    merge::mergesort(&input)
}

#[wasm_bindgen]
pub fn radixsort(input: Vec<i32>) -> Vec<i32> {
    radix::radixsort(&input)
}
