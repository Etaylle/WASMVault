//! BLAKE3 port of the reference implementation
//! (https://github.com/BLAKE3-team/BLAKE3/blob/master/reference_impl/reference_impl.rs).
//! Scalar only — SIMD is an intentional asymmetry for the research.

const OUT_LEN: usize = 32;
const BLOCK_LEN: usize = 64;
const CHUNK_LEN: usize = 1024;

const CHUNK_START: u32 = 1 << 0;
const CHUNK_END: u32 = 1 << 1;
const PARENT: u32 = 1 << 2;
const ROOT: u32 = 1 << 3;

const IV: [u32; 8] = [
    0x6a09_e667,
    0xbb67_ae85,
    0x3c6e_f372,
    0xa54f_f53a,
    0x510e_527f,
    0x9b05_688c,
    0x1f83_d9ab,
    0x5be0_cd19,
];

const MSG_PERMUTATION: [usize; 16] = [2, 6, 3, 10, 7, 0, 4, 13, 1, 11, 12, 5, 9, 14, 15, 8];

fn g(state: &mut [u32; 16], a: usize, b: usize, c: usize, d: usize, mx: u32, my: u32) {
    state[a] = state[a].wrapping_add(state[b]).wrapping_add(mx);
    state[d] = (state[d] ^ state[a]).rotate_right(16);
    state[c] = state[c].wrapping_add(state[d]);
    state[b] = (state[b] ^ state[c]).rotate_right(12);
    state[a] = state[a].wrapping_add(state[b]).wrapping_add(my);
    state[d] = (state[d] ^ state[a]).rotate_right(8);
    state[c] = state[c].wrapping_add(state[d]);
    state[b] = (state[b] ^ state[c]).rotate_right(7);
}

fn round(state: &mut [u32; 16], m: &[u32; 16]) {
    g(state, 0, 4, 8, 12, m[0], m[1]);
    g(state, 1, 5, 9, 13, m[2], m[3]);
    g(state, 2, 6, 10, 14, m[4], m[5]);
    g(state, 3, 7, 11, 15, m[6], m[7]);
    g(state, 0, 5, 10, 15, m[8], m[9]);
    g(state, 1, 6, 11, 12, m[10], m[11]);
    g(state, 2, 7, 8, 13, m[12], m[13]);
    g(state, 3, 4, 9, 14, m[14], m[15]);
}

fn permute(m: &mut [u32; 16]) {
    let mut tmp = [0u32; 16];
    for (i, slot) in tmp.iter_mut().enumerate() {
        *slot = m[MSG_PERMUTATION[i]];
    }
    *m = tmp;
}

fn compress(
    cv: &[u32; 8],
    block: &[u32; 16],
    counter: u64,
    block_len: u32,
    flags: u32,
) -> [u32; 16] {
    let counter_lo = counter as u32;
    let counter_hi = (counter >> 32) as u32;
    let mut state: [u32; 16] = [
        cv[0], cv[1], cv[2], cv[3], cv[4], cv[5], cv[6], cv[7], IV[0], IV[1], IV[2], IV[3],
        counter_lo, counter_hi, block_len, flags,
    ];
    let mut block = *block;
    for r in 0..7 {
        round(&mut state, &block);
        if r < 6 {
            permute(&mut block);
        }
    }
    state
}

fn compress_to_cv(
    cv: &[u32; 8],
    block: &[u32; 16],
    counter: u64,
    block_len: u32,
    flags: u32,
) -> [u32; 8] {
    let state = compress(cv, block, counter, block_len, flags);
    let mut out = [0u32; 8];
    for (i, slot) in out.iter_mut().enumerate() {
        *slot = state[i] ^ state[i + 8];
    }
    out
}

fn words_from_le_bytes(bytes: &[u8; BLOCK_LEN]) -> [u32; 16] {
    let mut words = [0u32; 16];
    for (i, word) in words.iter_mut().enumerate() {
        let off = i * 4;
        *word = u32::from_le_bytes(bytes[off..off + 4].try_into().unwrap());
    }
    words
}

struct Output {
    input_cv: [u32; 8],
    block_words: [u32; 16],
    counter: u64,
    block_len: u32,
    flags: u32,
}

impl Output {
    fn chaining_value(&self) -> [u32; 8] {
        compress_to_cv(
            &self.input_cv,
            &self.block_words,
            self.counter,
            self.block_len,
            self.flags,
        )
    }

    fn root_32(&self) -> [u8; OUT_LEN] {
        let state = compress(
            &self.input_cv,
            &self.block_words,
            0,
            self.block_len,
            self.flags | ROOT,
        );
        let mut out = [0u8; OUT_LEN];
        for i in 0..8 {
            let word = state[i] ^ state[i + 8];
            out[i * 4..i * 4 + 4].copy_from_slice(&word.to_le_bytes());
        }
        out
    }
}

struct ChunkState {
    cv: [u32; 8],
    chunk_counter: u64,
    block: [u8; BLOCK_LEN],
    block_len: u8,
    blocks_compressed: u8,
    flags: u32,
}

impl ChunkState {
    fn new(key_words: [u32; 8], chunk_counter: u64, flags: u32) -> Self {
        Self {
            cv: key_words,
            chunk_counter,
            block: [0; BLOCK_LEN],
            block_len: 0,
            blocks_compressed: 0,
            flags,
        }
    }

    fn len(&self) -> usize {
        BLOCK_LEN * self.blocks_compressed as usize + self.block_len as usize
    }

    fn start_flag(&self) -> u32 {
        if self.blocks_compressed == 0 {
            CHUNK_START
        } else {
            0
        }
    }

    fn update(&mut self, input: &[u8]) -> usize {
        let mut offset = 0;
        while offset < input.len() {
            if self.block_len as usize == BLOCK_LEN {
                let block_words = words_from_le_bytes(&self.block);
                self.cv = compress_to_cv(
                    &self.cv,
                    &block_words,
                    self.chunk_counter,
                    BLOCK_LEN as u32,
                    self.flags | self.start_flag(),
                );
                self.blocks_compressed += 1;
                self.block = [0; BLOCK_LEN];
                self.block_len = 0;
            }
            let want = BLOCK_LEN - self.block_len as usize;
            let take = want.min(input.len() - offset);
            let start = self.block_len as usize;
            self.block[start..start + take].copy_from_slice(&input[offset..offset + take]);
            self.block_len += take as u8;
            offset += take;
        }
        offset
    }

    fn output(&self) -> Output {
        let block_words = words_from_le_bytes(&self.block);
        Output {
            input_cv: self.cv,
            block_words,
            counter: self.chunk_counter,
            block_len: u32::from(self.block_len),
            flags: self.flags | self.start_flag() | CHUNK_END,
        }
    }
}

fn parent_output(left_cv: [u32; 8], right_cv: [u32; 8], key_words: [u32; 8], flags: u32) -> Output {
    let mut block = [0u32; 16];
    block[..8].copy_from_slice(&left_cv);
    block[8..].copy_from_slice(&right_cv);
    Output {
        input_cv: key_words,
        block_words: block,
        counter: 0,
        block_len: BLOCK_LEN as u32,
        flags: flags | PARENT,
    }
}

fn parent_cv(left: [u32; 8], right: [u32; 8], key_words: [u32; 8], flags: u32) -> [u32; 8] {
    parent_output(left, right, key_words, flags).chaining_value()
}

pub struct Hasher {
    chunk_state: ChunkState,
    key_words: [u32; 8],
    cv_stack: [[u32; 8]; 54],
    cv_stack_len: usize,
    flags: u32,
    finalized: bool,
}

impl Hasher {
    pub fn new() -> Self {
        let key_words = IV;
        let flags = 0;
        Self {
            chunk_state: ChunkState::new(key_words, 0, flags),
            key_words,
            cv_stack: [[0u32; 8]; 54],
            cv_stack_len: 0,
            flags,
            finalized: false,
        }
    }

    pub fn update(&mut self, input: &[u8]) {
        assert!(!self.finalized, "Blake3: update() after finalize()");
        let mut offset = 0;
        while offset < input.len() {
            if self.chunk_state.len() == CHUNK_LEN {
                let chunk_cv = self.chunk_state.output().chaining_value();
                let total_chunks = self.chunk_state.chunk_counter + 1;
                self.add_chunk_cv(chunk_cv, total_chunks);
                self.chunk_state = ChunkState::new(self.key_words, total_chunks, self.flags);
            }
            let want = CHUNK_LEN - self.chunk_state.len();
            let take = want.min(input.len() - offset);
            let consumed = self.chunk_state.update(&input[offset..offset + take]);
            offset += consumed;
        }
    }

    pub fn finalize(mut self) -> [u8; OUT_LEN] {
        assert!(!self.finalized, "Blake3: finalize() after finalize()");
        self.finalized = true;
        let mut output = self.chunk_state.output();
        for i in (0..self.cv_stack_len).rev() {
            let chaining = output.chaining_value();
            output = parent_output(self.cv_stack[i], chaining, self.key_words, self.flags);
        }
        output.root_32()
    }

    fn add_chunk_cv(&mut self, new_cv: [u32; 8], total_chunks: u64) {
        let mut cv = new_cv;
        let mut chunks = total_chunks;
        while chunks & 1 == 0 {
            if self.cv_stack_len == 0 {
                break;
            }
            self.cv_stack_len -= 1;
            let left = self.cv_stack[self.cv_stack_len];
            cv = parent_cv(left, cv, self.key_words, self.flags);
            chunks >>= 1;
        }
        assert!(self.cv_stack_len < self.cv_stack.len(), "cv_stack overflow");
        self.cv_stack[self.cv_stack_len] = cv;
        self.cv_stack_len += 1;
    }
}

impl Default for Hasher {
    fn default() -> Self {
        Self::new()
    }
}

pub fn hash(input: &[u8]) -> [u8; OUT_LEN] {
    let mut h = Hasher::new();
    h.update(input);
    h.finalize()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hex_to_bytes(s: &str) -> Vec<u8> {
        (0..s.len())
            .step_by(2)
            .map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap())
            .collect()
    }

    fn test_input(len: usize) -> Vec<u8> {
        (0..len).map(|i| (i % 251) as u8).collect()
    }

    #[test]
    fn length_zero() {
        assert_eq!(
            hash(&[]).to_vec(),
            hex_to_bytes("af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262")
        );
    }

    #[test]
    fn length_one() {
        assert_eq!(
            hash(&test_input(1)).to_vec(),
            hex_to_bytes("2d3adedff11b61f14c886e35afa036736dcd87a74d27b5c1510225d0f592e213")
        );
    }

    #[test]
    fn length_64() {
        assert_eq!(
            hash(&test_input(64)).to_vec(),
            hex_to_bytes("4eed7141ea4a5cd4b788606bd23f46e212af9cacebacdc7d1f4c6dc7f2511b98")
        );
    }

    #[test]
    fn length_1024() {
        assert_eq!(
            hash(&test_input(1024)).to_vec(),
            hex_to_bytes("42214739f095a406f3fc83deb889744ac00df831c10daa55189b5d121c855af7")
        );
    }

    #[test]
    fn length_1025() {
        assert_eq!(
            hash(&test_input(1025)).to_vec(),
            hex_to_bytes("d00278ae47eb27b34faecf67b4fe263f82d5412916c1ffd97c8cb7fb814b8444")
        );
    }

    #[test]
    fn streaming_matches_oneshot() {
        let input = test_input(5_000);
        let one_shot = hash(&input);
        let mut h = Hasher::new();
        for chunk in input.chunks(37) {
            h.update(chunk);
        }
        assert_eq!(one_shot, h.finalize());
    }
}
