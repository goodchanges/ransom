import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { validateMouth, validatePhoto } from "../convex/lib/photo";

const fixture = (name: string) => new Uint8Array(readFileSync(`public/samples/${name}.jpg`));
const teddy = fixture("toy-2");

it("reads dimensions from real JPEGs without trusting a filename or client fields", () => {
  for (const name of ["toy-1", "toy-2", "toy-3", "proof-messy", "proof-no-spoon", "proof-clean"]) {
    const original = fixture(name);
    const { width, height, jpeg } = validatePhoto(original.buffer);
    expect({ width, height }).toEqual({ width: 1280, height: 720 });
    expect(Buffer.from(jpeg).equals(original)).toBe(true);
  }
});

it("rejects unrelated bytes, truncated scans, trailing payloads and excessive size", () => {
  for (const image of [
    new Uint8Array(), Uint8Array.of(0x89, 0x50, 0x4e, 0x47),
    Uint8Array.of(0xff, 0xd8, 0xff, 0xd9), teddy.slice(0, 40), teddy.slice(0, -1),
    new Uint8Array(teddy.length + 1), new Uint8Array(1024 * 1024 + 1),
  ]) {
    if (image.length > teddy.length) image.set(teddy);
    expect(() => validatePhoto(image.buffer)).toThrow();
  }
});

function segment(marker: number, text: string) {
  const body = new TextEncoder().encode(text);
  const length = body.length + 2;
  return Uint8Array.of(0xff, marker, length >> 8, length & 255, ...body);
}

it("removes GPS, XMP, Photoshop and comments before, between and after image segments", () => {
  const location = "GPSLatitude=12.3456 GPSLongitude=78.9012";
  const frame = teddy.findIndex((b, i) => b === 0xff && teddy[i + 1] === 0xc0);
  expect(frame).toBeGreaterThan(0);
  const upload = new Uint8Array(Buffer.concat([
    teddy.subarray(0, 2),
    segment(0xe1, "Exif\0\0" + location),
    segment(0xe1, "http://ns.adobe.com/xap/1.0/\0" + location),
    teddy.subarray(2, frame),
    segment(0xed, "Photoshop 3.0\0" + location),
    teddy.subarray(frame, -2),
    segment(0xfe, location),
    teddy.subarray(-2),
  ]));
  const { width, height, jpeg } = validatePhoto(upload.buffer);
  expect({ width, height }).toEqual({ width: 1280, height: 720 });
  expect(Buffer.from(jpeg).includes(location)).toBe(false);
  expect(Buffer.from(jpeg).equals(teddy)).toBe(true);
  expect(Buffer.from(upload).includes(location)).toBe(true);
});

it("rejects corrupt lengths even in segments that would be stripped", () => {
  for (const marker of [0xe1, 0xed, 0xfe]) {
    for (const length of [0, 1, 400]) {
      const image = new Uint8Array(Buffer.concat([
        teddy.subarray(0, -2), Uint8Array.of(0xff, marker, length >> 8, length & 255), teddy.subarray(-2),
      ]));
      expect(() => validatePhoto(image.buffer)).toThrow();
    }
  }
});

it("allows the browser's single-part colour profile but rejects a mismatched segment size", () => {
  const image = new Uint8Array(teddy.length + 146);
  image.set(teddy.subarray(0, 2));
  image.set([0xff, 0xe2, 0, 144], 2);
  image.set(new TextEncoder().encode("ICC_PROFILE\0\x01\x01"), 6);
  image.set([0, 0, 0, 128], 20);
  image.set(new TextEncoder().encode("acsp"), 56);
  image.set(new TextEncoder().encode("GPSLatitude=12.3456"), 88);
  image.set(teddy.subarray(2), 148);
  const { width, height, jpeg } = validatePhoto(image.buffer);
  expect({ width, height }).toEqual({ width: 1280, height: 720 });
  expect(Buffer.from(jpeg).equals(teddy)).toBe(true);
  image[23] = 129;
  expect(() => validatePhoto(image.buffer)).toThrow();
});

it("checks both JPEG dimensions against the limit", () => {
  const sof = teddy.findIndex((b, i) => b === 0xff && [0xc0, 0xc2].includes(teddy[i + 1]!));
  expect(sof).toBeGreaterThan(0);
  for (const offset of [5, 7]) for (const dimension of [0, 1281]) {
    const image = teddy.slice();
    new DataView(image.buffer).setUint16(sof + offset, dimension);
    expect(() => validatePhoto(image.buffer)).toThrow();
  }
});

it("requires a finite normalized mouth with both ends on the photo", () => {
  const mouth = { x: 0.5, y: 0.3, width: 0.1 };
  expect(() => validateMouth(mouth)).not.toThrow();
  expect(() => validateMouth({ ...mouth, width: 1 })).not.toThrow();
  for (const invalid of [
    { x: NaN }, { y: Infinity }, { width: -Infinity }, { x: 0.04 }, { x: 0.96 },
    { y: -0.1 }, { y: 1.1 }, { width: 0 }, { width: -0.1 }, { width: 1.1 },
  ]) {
    expect(() => validateMouth({ ...mouth, ...invalid })).toThrow();
  }
});
