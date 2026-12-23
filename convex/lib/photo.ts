export function validateMouth({ x, y, width }: { x: number; y: number; width: number }): void {
  if (![x, y, width].every(Number.isFinite) || width <= 0 || width > 1 ||
      x < width / 2 || x > 1 - width / 2 || y < 0 || y > 1) {
    throw new Error("Place the whole mouth on the photo.");
  }
}

function invalid(): never {
  throw new Error("Upload a re-encoded JPEG up to 1280 pixels per side and 1 MiB.");
}

// Validate the container of an 8-bit baseline or progressive JPEG. Strip
// metadata by segment length so compressed pixels are preserved verbatim.
export function validatePhoto(bytes: ArrayBuffer): { width: number; height: number; jpeg: ArrayBuffer } {
  const data = new DataView(bytes);
  const size = data.byteLength;
  if (size < 4 || size > 1024 * 1024 || data.getUint16(0) !== 0xffd8) invalid();

  let photo: { width: number; height: number } | undefined;
  let quantization = false;
  let huffman = false;
  let scanned = false;
  let cleaned: Uint8Array<ArrayBuffer> | undefined;
  let kept = 0;
  let keepFrom = 0;
  let pos = 2;
  while (pos < size) {
    const start = pos;
    if (data.getUint8(pos++) !== 0xff) invalid();
    while (pos < size && data.getUint8(pos) === 0xff) pos++;
    if (pos >= size) invalid();
    const marker = data.getUint8(pos++);
    const metadata = marker === 0xfe || (marker >= 0xe1 && marker <= 0xef);
    if (marker === 0xd9) {
      if (!photo || !scanned || pos !== size) invalid();
      if (!cleaned) return { ...photo, jpeg: bytes };
      cleaned.set(new Uint8Array(bytes, keepFrom), kept);
      return { ...photo, jpeg: cleaned.buffer.slice(0, kept + size - keepFrom) };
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
      // JFIF without an embedded thumbnail.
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
    } else if (!metadata && (marker !== 0xdd || length !== 4)) {
      invalid();
    }

    if (metadata) {
      // Even valid ICC profiles may carry private tags. Browser canvas
      // uses sRGB, so the cleaned JPEG needs no embedded profile.
      // Copy the preceding run only once, even with multiple consecutive tags.
      cleaned ??= new Uint8Array(size);
      cleaned.set(new Uint8Array(bytes, keepFrom, start - keepFrom), kept);
      kept += start - keepFrom;
      keepFrom = end;
    }
    pos = end;
  }
  return invalid();
}
