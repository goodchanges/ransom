export function validateMouth({ x, y, width }: { x: number; y: number; width: number }): void {
  if (![x, y, width].every(Number.isFinite) || width <= 0 || width > 1 ||
      x < width / 2 || x > 1 - width / 2 || y < 0 || y > 1) {
    throw new Error("Place the whole mouth on the photo.");
  }
}

function invalid(): never {
  throw new Error("Upload a re-encoded JPEG up to 1280 pixels per side and 1 MiB.");
}

// Inspect the JPEG container, not the pixels. Only ordinary 8-bit baseline
// and progressive images without EXIF, XMP, or comments are accepted.
export function validatePhoto(bytes: ArrayBuffer): { width: number; height: number } {
  const data = new DataView(bytes);
  const size = data.byteLength;
  if (size < 4 || size > 1024 * 1024 || data.getUint16(0) !== 0xffd8) invalid();

  let photo: { width: number; height: number } | undefined;
  let quantization = false;
  let huffman = false;
  let scanned = false;
  let pos = 2;
  while (pos < size) {
    if (data.getUint8(pos++) !== 0xff) invalid();
    while (pos < size && data.getUint8(pos) === 0xff) pos++;
    if (pos >= size) invalid();
    const marker = data.getUint8(pos++);
    if (marker === 0xd9) {
      if (!photo || !scanned || pos !== size) invalid();
      return photo;
    }
    if (pos + 2 > size) invalid();
    const length = data.getUint16(pos);
    const end = pos + length;
    if (length < 2 || end > size) invalid();

    if (marker === 0xc0 || marker === 0xc2) {
      if (photo || length < 11 || data.getUint8(pos + 2) !== 8) invalid();
      const height = data.getUint16(pos + 3);
      const width = data.getUint16(pos + 5);
      const channels = data.getUint8(pos + 7);
      if (length !== 8 + 3 * channels || (channels !== 1 && channels !== 3) ||
          !width || !height || width > 1280 || height > 1280) invalid();
      photo = { width, height };
    } else if (marker === 0xdb) {
      if (length < 67) invalid();
      quantization = true;
    } else if (marker === 0xc4) {
      if (length < 20) invalid();
      huffman = true;
    } else if (marker === 0xda) {
      if (!photo || !quantization || !huffman || length < 8 ||
          length !== 6 + 2 * data.getUint8(pos + 2)) invalid();
      // Skip compressed data, including escaped FF bytes and restart markers.
      pos = end;
      while (pos + 1 < size) {
        if (data.getUint8(pos) !== 0xff) { pos++; continue; }
        const next = data.getUint8(pos + 1);
        if (next !== 0 && (next < 0xd0 || next > 0xd7)) break;
        pos += 2;
      }
      if (pos === end) invalid();
      scanned = true;
      continue;
    } else if (marker === 0xe0) {
      // JFIF without an embedded thumbnail. Reject EXIF, GPS and comments.
      if (length !== 16 || data.getUint32(pos + 2) !== 0x4a464946 ||
          data.getUint8(pos + 6) !== 0 || data.getUint16(pos + 14) !== 0) invalid();
    } else if (marker === 0xe2) {
      // Chrome canvas includes a single-part ICC profile even for sRGB.
      const signature = "ICC_PROFILE\0\x01\x01";
      if (length < 16 + 128 || data.getUint32(pos + 16) !== length - 16 ||
          data.getUint32(pos + 16 + 36) !== 0x61637370) invalid(); // "acsp"
      for (let i = 0; i < signature.length; i++) {
        if (data.getUint8(pos + 2 + i) !== signature.charCodeAt(i)) invalid();
      }
    } else if (marker !== 0xdd || length !== 4) {
      invalid();
    }
    pos = end;
  }
  return invalid();
}
