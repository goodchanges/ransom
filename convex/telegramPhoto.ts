"use node";

import jpeg from "jpeg-js";
import { PNG } from "pngjs";
import { env } from "./_generated/server";
import type { photoProblems } from "./lib/lines";
import { reencodePhoto } from "./lib/checkImage";
import { telegramMaxBytes, telegramMaxPixels, telegramMaxSide, validatePhoto, validateTelegramJpeg } from "./lib/photo";

type Download =
  | { kind: "ok"; jpeg: ArrayBuffer }
  | { kind: "retry"; delayMs: number }
  | { kind: "error"; issue: keyof typeof photoProblems };

// Bound the actual stream even if Content-Length is absent or misleading.
async function readLimited(response: Response, limit: number) {
  if (!response.body || Number(response.headers.get("content-length")) > limit) {
    await response.body?.cancel();
    throw new Error("Invalid size.");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new Error("Invalid size.");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks, size);
}

function decodePng(bytes: Buffer) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!bytes.subarray(0, 8).equals(signature) || bytes.readUInt32BE(8) !== 13 ||
      bytes.toString("latin1", 12, 16) !== "IHDR") throw new Error("Invalid PNG.");
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  // pngjs caps inflated bytes at the declared image size only for
  // non-interlaced PNGs. Reject duplicate headers before decoding.
  if (!width || !height || width > telegramMaxSide || height > telegramMaxSide ||
      width * height > telegramMaxPixels || bytes[28] !== 0) throw new Error("Unsupported PNG.");
  let palette = false;
  for (let i = 33; i < bytes.length;) {
    const size = bytes.readUInt32BE(i);
    const type = bytes.toString("latin1", i + 4, i + 8);
    i += size + 12;
    if (i > bytes.length || type === "IHDR" || type === "acTL" ||
        (type === "PLTE" && (palette || size > 768))) throw new Error("Invalid PNG chunk.");
    if (type === "PLTE") palette = true;
  }
  const image = PNG.sync.read(bytes, { checkCRC: true });
  // Flatten transparency on white, matching the site's canvas.
  for (let i = 0; i < image.data.length; i += 4) {
    const alpha = image.data[i + 3]! / 255;
    if (alpha === 1) continue;
    for (let c = i; c < i + 3; c++) image.data[c] = Math.round(image.data[c]! * alpha + 255 * (1 - alpha));
  }
  return image;
}

function decodeJpeg(bytes: Buffer) {
  const clean = validateTelegramJpeg(new Uint8Array(bytes).buffer);
  return jpeg.decode(clean.jpeg, {
    useTArray: true, tolerantDecoding: false, maxResolutionInMP: 13, maxMemoryUsageInMB: 224,
  });
}

// The worker owns retry scheduling and rechecks that this request is still
// active before each attempt. Neither URLs nor response bodies escape here.
export async function downloadPhoto(attachmentId: string, attempt: number,
  purpose: "toy" | "proof" = "toy"): Promise<Download> {
  const project = env.PHOTON_PROJECT_ID;
  const key = env.PHOTON_API_KEY;
  if (!project || !key || !attachmentId || !Number.isInteger(attempt) || attempt < 0 || attempt > 2) {
    return { kind: "error", issue: "download" };
  }
  try {
    const url = `https://api.photon.codes/v1/projects/${encodeURIComponent(project)}/attachments/${encodeURIComponent(attachmentId)}/content`;
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${key}`, "Photon-Version": "2026-07-01" },
      redirect: "error", signal: AbortSignal.timeout(8_000),
    });
    if (response.status === 409 && attempt < 2) {
      const error = JSON.parse((await readLimited(response, 8192)).toString());
      if (error?.code === "ATTACHMENT_NOT_READY") {
        const seconds = Number(response.headers.get("retry-after"));
        if (seconds > 15) return { kind: "error", issue: "download" };
        return { kind: "retry", delayMs: seconds > 0 ? Math.ceil(seconds * 1000) : 5000 };
      }
    }
    if (!response.ok) return { kind: "error", issue: "download" };
    const type = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
    if (type !== "image/jpeg" && type !== "image/png") {
      await response.body?.cancel();
      return { kind: "error", issue: "format" };
    }
    try {
      const bytes = await readLimited(response, telegramMaxBytes);
      const pixels = type === "image/jpeg" ? decodeJpeg(bytes) : decodePng(bytes);
      const encoded = reencodePhoto(pixels, purpose === "proof" ? 768 : 1280);
      return { kind: "ok", jpeg: validatePhoto(encoded).jpeg };
    } catch {
      return { kind: "error", issue: "format" };
    }
  } catch {
    return { kind: "error", issue: "download" };
  }
}
