"use node";

import jpeg from "jpeg-js";
import type { validatePhoto } from "./photo";

type Photo = ReturnType<typeof validatePhoto>;

// Use only the server-validated upload. Square padding on toy checks gives
// both coordinate axes the same scale. It never appears on the tape.
export function checkImage(photo: Photo, square: boolean) {
  const longest = Math.max(photo.width, photo.height);
  const side = Math.min(768, longest);
  const width = Math.max(1, Math.round(photo.width * side / longest));
  const height = Math.max(1, Math.round(photo.height * side / longest));
  const left = square ? Math.floor((side - width) / 2) : 0;
  // Keep the landscape top edge fixed. Centre portraits horizontally.
  const top = 0;
  const frame = { left, top, width, height, side };
  if (longest === side && (!square || width === height)) return { jpeg: photo.jpeg, frame };

  const source = jpeg.decode(photo.jpeg, {
    useTArray: true, tolerantDecoding: false, maxResolutionInMP: 2, maxMemoryUsageInMB: 48,
  });
  const stride = square ? side : width;
  const data = new Uint8Array(stride * (square ? side : height) * 4).fill(128);
  // A 1280px edge shrinks by at most 1.67x. Average the source pixels in
  // each destination cell so even small features contribute.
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
  const encoded = jpeg.encode({ width: stride, height: square ? side : height, data }, 88);
  return { jpeg: new Uint8Array(encoded.data).buffer, frame };
}
