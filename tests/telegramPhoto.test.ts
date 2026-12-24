import { readFileSync } from "node:fs";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { telegramMaxBytes, validatePhoto } from "../convex/lib/photo";
import { downloadPhoto } from "../convex/telegramPhoto";

const fetchPhoto = vi.fn<typeof fetch>();
const sample = readFileSync("public/samples/toy-1.jpg");
const response = (image: Uint8Array, type = "image/jpeg") => new Response(new Uint8Array(image), {
  headers: { "Content-Type": type },
});

beforeEach(() => {
  vi.stubEnv("PHOTON_PROJECT_ID", "test-project");
  vi.stubEnv("PHOTON_API_KEY", crypto.randomUUID());
  vi.stubGlobal("fetch", fetchPhoto.mockReset());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("honours Retry-After and gives up after the third download attempt", async () => {
  fetchPhoto.mockImplementation(async () => Response.json({ code: "ATTACHMENT_NOT_READY" },
    { status: 409, headers: { "Retry-After": "7" } }));
  for (const attempt of [0, 1]) {
    expect(await downloadPhoto("test/photo", attempt)).toEqual({ kind: "retry", delayMs: 7000 });
  }
  for (const attempt of [2, 3]) {
    expect(await downloadPhoto("test/photo", attempt)).toMatchObject({ kind: "error" });
  }
  expect(fetchPhoto).toHaveBeenCalledTimes(3);
  expect(fetchPhoto.mock.calls[0]![0]).toBe("https://api.photon.codes/v1/projects/test-project/attachments/test%2Fphoto/content");
  expect(fetchPhoto.mock.calls[0]![1]).toMatchObject({
    redirect: "error", headers: { "Photon-Version": "2026-07-01", Authorization: expect.stringMatching(/^Bearer /) },
  });
});

it("retries only not-ready attachments with a bounded delay and never returns a raw error", async () => {
  const error = (code: string, delay?: string) => Response.json({ code },
    { status: 409, headers: delay ? { "retry-after": delay } : {} });
  fetchPhoto.mockResolvedValueOnce(error("ATTACHMENT_NOT_READY"))
    .mockResolvedValueOnce(error("ATTACHMENT_NOT_READY", "7200"))
    .mockResolvedValueOnce(error("private"))
    .mockRejectedValueOnce(new Error("private"));
  expect(await downloadPhoto("x", 0)).toEqual({ kind: "retry", delayMs: 5000 });
  for (let i = 0; i < 3; i++) {
    const result = await downloadPhoto("x", 0);
    expect(result.kind).toBe("error");
    expect(JSON.stringify(result)).not.toContain("private");
  }
});

it("resizes a large Telegram JPEG over 1 MiB and removes split ICC, EXIF and comment bytes", async () => {
  const width = 1600;
  const height = 900;
  let seed = 900;
  const data = Uint8Array.from({ length: width * height * 4 }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed >>> 24;
  });
  const original = jpeg.encode({ width, height, data }, 90).data;
  const segment = (marker: number, text: string) => Buffer.concat([Buffer.from([255, marker, 0, text.length + 2]), Buffer.from(text)]);
  const bytes = Buffer.concat([
    original.subarray(0, 2), segment(225, "Exif\0\0private-GPS"),
    segment(226, "ICC_PROFILE\0\x01\x02private-tag"), segment(226, "ICC_PROFILE\0\x02\x02private-tag"),
    segment(254, "private-comment"), original.subarray(2),
  ]);
  expect(bytes.length).toBeGreaterThan(1024 * 1024);
  expect(() => validatePhoto(new Uint8Array(bytes).buffer)).toThrow();
  fetchPhoto.mockResolvedValueOnce(response(bytes));
  const result = await downloadPhoto("large", 0);
  if (result.kind !== "ok") throw new Error("Expected a re-encoded JPEG");
  expect(validatePhoto(result.jpeg)).toMatchObject({ width: 1280, height: 720 });
  expect(Buffer.from(result.jpeg).includes("private")).toBe(false);
});

it("converts a portrait PNG proof to a 768px JPEG and composites transparent pixels on white", async () => {
  const image = new PNG({ width: 800, height: 1600, fill: true });
  image.data.fill(0);
  fetchPhoto.mockResolvedValueOnce(response(PNG.sync.write(image), "image/png; charset=binary"));
  const result = await downloadPhoto("portrait", 0, "proof");
  if (result.kind !== "ok") throw new Error("Expected a resized proof JPEG");
  expect(validatePhoto(result.jpeg)).toMatchObject({ width: 384, height: 768 });
  const pixels = jpeg.decode(result.jpeg, { useTArray: true });
  expect(pixels.data[0]).toBeGreaterThan(250);
});

it("refuses false file types, broken scans and excessive declared or streamed sizes", async () => {
  const tiny = new PNG({ width: 4, height: 4, fill: true });
  const png = PNG.sync.write(tiny);
  const large = Buffer.from(png);
  large.writeUInt32BE(9999999, 16);
  const duplicate = Buffer.concat([png.subarray(0, 33), png.subarray(8)]);
  for (const invalid of [
    response(sample, "image/png"), response(png, "image/jpeg"), response(sample, "image/gif"),
    response(sample.subarray(0, -2)), response(large, "image/png"), response(duplicate, "image/png"),
    response(new Uint8Array(telegramMaxBytes + 1)), response(new Uint8Array()),
    new Response(sample, { headers: { "content-type": "image/jpeg", "content-length": String(telegramMaxBytes + 1) } }),
  ]) {
    fetchPhoto.mockResolvedValueOnce(invalid);
    expect(await downloadPhoto("invalid", 0)).toMatchObject({
      kind: "error", issue: "format",
    });
  }
});
