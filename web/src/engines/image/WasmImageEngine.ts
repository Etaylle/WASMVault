import * as wasm from '../../wasm/image/wasm_image';

import type { GaussianRadius, ImageEngine, RGBAImage } from './ImageEngine';

export class WasmImageEngine implements ImageEngine {
  grayscale(input: RGBAImage): RGBAImage {
    const data = wasm.grayscale(input.data, input.width, input.height);
    return { width: input.width, height: input.height, data };
  }

  gaussianBlur(input: RGBAImage, radius: GaussianRadius): RGBAImage {
    const data = wasm.gaussian_blur(input.data, input.width, input.height, radius);
    return { width: input.width, height: input.height, data };
  }

  otsuThreshold(input: RGBAImage): RGBAImage {
    const data = wasm.otsu_threshold(input.data, input.width, input.height);
    return { width: input.width, height: input.height, data };
  }
}
