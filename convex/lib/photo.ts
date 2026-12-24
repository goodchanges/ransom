export function validateMouth({ x, y, width }: { x: number; y: number; width: number }): void {
  if (![x, y, width].every(Number.isFinite) || width <= 0 || width > 1 ||
      x < width / 2 || x > 1 - width / 2 || y < 0 || y > 1) {
    throw new Error("Place the whole mouth on the photo.");
  }
}

function invalid(): never {
  throw new Error("Upload a re-encoded JPEG up to 1280 pixels per side and 1 MiB.");
}

export function validatePhoto(bytes: ArrayBuffer) {
  return parseJpeg(bytes, 1280, 1024 * 1024);
}

// Telegram skips browser re-encoding. This larger envelope is only for
// decoding. Re-encoded output must still pass the normal upload validator.
export const telegramMaxBytes = 8 * 1024 * 1024;
export const telegramMaxSide = 8192;
export const telegramMaxPixels = 12 * 1024 * 1024;

export function validateTelegramJpeg(bytes: ArrayBuffer) {
  const photo = parseJpeg(bytes, telegramMaxSide, telegramMaxBytes);
  if (photo.width * photo.height > telegramMaxPixels) invalid();
  return photo;
}

// Validate the container of an 8-bit baseline or progressive JPEG. Strip
// metadata by segment length so compressed pixels are preserved verbatim.
function parseJpeg(bytes: ArrayBuffer, maxSide: number, maxBytes: number) {
  const data = new DataView(bytes);
  const size = data.byteLength;
  if (size < 4 || size > maxBytes || data.getUint16(0) !== 0xffd8) invalid();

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
          !width || !height || width > maxSide || height > maxSide) invalid();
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
    } else if (!metadata && (marker !== 0xdd || length !== 4)) {
      invalid();
    }

    if (metadata) {
      // APP2 may contain part of an ICC profile or arbitrary private data.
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
