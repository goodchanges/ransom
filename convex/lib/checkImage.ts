"use node";

import jpeg, { type RawImageData } from "jpeg-js";
import type { validatePhoto } from "./photo";

type Photo = ReturnType<typeof validatePhoto>;

function layout(photo: { width: number; height: number }, limit: number, square: boolean) {
  const longest = Math.max(photo.width, photo.height);
  const side = Math.min(limit, longest);
  const width = Math.max(1, Math.round(photo.width * side / longest));
  const height = Math.max(1, Math.round(photo.height * side / longest));
  const left = square ? Math.floor((side - width) / 2) : 0;
  // Keep the landscape top edge fixed. Centre portraits horizontally.
  return { left, top: 0, width, height, side };
}

// Average the source pixels in each destination cell. Emit only pixels,
// never decoder metadata such as JPEG comments or EXIF.
function resize(source: RawImageData<Uint8Array>, frame: ReturnType<typeof layout>, square: boolean) {
  const { width, height, left, top, side } = frame;
  const stride = square ? side : width;
  const data = new Uint8Array(stride * (square ? side : height) * 4).fill(128);
  for (let y = 0; y < height; y++) {
    const y0 = Math.floor(y * source.height / height);
    const y1 = Math.floor((y + 1) * source.height / height);
    for (let x = 0; x < width; x++) {
      const x0 = Math.floor(x * source.width / width);
      const x1 = Math.floor((x + 1) * source.width / width);
      const offset = ((y + top) * stride + x + left) * 4;
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let j = y0; j < y1; j++) {
          for (let i = x0; i < x1; i++) sum += source.data[(j * source.width + i) * 4 + c]!;
        }
        data[offset + c] = Math.round(sum / ((y1 - y0) * (x1 - x0)));
      }
    }
  }
  return { width: stride, height: square ? side : height, data };
}

export function reencodePhoto(source: RawImageData<Uint8Array>, limit: 256 | 768 | 1280) {
  const pixels = resize(source, layout(source, limit, false), false);
  for (const quality of limit === 256 ? [74] : [88, 72, 55, 40]) {
    const encoded = jpeg.encode(pixels, quality);
    if (encoded.data.length <= 1024 * 1024) return new Uint8Array(encoded.data).buffer;
  }
  throw new Error("Photo too large.");
}

// Use only the server-validated upload. Square padding on toy checks gives
// both coordinate axes the same scale. It never appears on the tape.
export function checkImage(photo: Photo, square: boolean) {
  const frame = layout(photo, 768, square);
  if (Math.max(photo.width, photo.height) <= 768 && (!square || photo.width === photo.height)) {
    return { jpeg: photo.jpeg, frame };
  }
  const source = jpeg.decode(photo.jpeg, {
    useTArray: true, tolerantDecoding: false, maxResolutionInMP: 2, maxMemoryUsageInMB: 48,
  });
  const encoded = jpeg.encode(resize(source, frame, square), 88);
  return { jpeg: new Uint8Array(encoded.data).buffer, frame };
}
