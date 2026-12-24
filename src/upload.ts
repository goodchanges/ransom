import { durationForCase } from "../convex/lib/story";
import type { Mouth } from "./components/tapeScene";

export const toyPrivacy = "Photos go to Groq for checks. Toys and objects only. We delete refused photos immediately, unused ones after 15 min and demos after 24 h. Other cases and toys are deleted on End case or 30 days after the deadline.";
export const proofPrivacy = "We send photos to Groq for checks. Toys and objects only. Deleted within 24 h or immediately if refused.";

export function photoSize(width: number, height: number, limit: 768 | 1280 = 1280) {
  const scale = Math.min(1, limit / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

// Only the re-encoded pixels go to Convex, even when the original was a small JPEG.
export async function encodePhoto(file: File, limit: 768 | 1280 = 1280): Promise<ArrayBuffer> {
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    const { width, height } = photoSize(image.naturalWidth, image.naturalHeight, limit);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error();
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);
    for (const quality of [0.88, 0.72, 0.55, 0.4]) {
      const jpeg = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
      if (jpeg?.type === "image/jpeg" && jpeg.size > 0 && jpeg.size <= 1024 * 1024) return jpeg.arrayBuffer();
    }
  } catch {
    throw new Error("Couldn’t open that photo. Try a JPEG or PNG.");
  } finally {
    URL.revokeObjectURL(url);
  }
  throw new Error("That photo is still too large. Try a smaller one.");
}

export function positionMouth({ x, y, width }: Mouth): Mouth {
  return {
    x: Math.max(width / 2, Math.min(1 - width / 2, x)),
    y: Math.max(0, Math.min(1, y)),
    width,
  };
}

export const timeChoices = ["90-second try", "1 hour", "Tonight", "Tomorrow"] as const;
export type TimeChoice = typeof timeChoices[number];

export function durationForChoice(choice: TimeChoice, now?: number) {
  if (choice === "90-second try") return durationForCase(true);
  if (choice === "1 hour") return durationForCase(false, 3_600_000);
  if (now === undefined) return;
  // Use the visitor's time zone but the case clock's estimate of server time.
  const midnight = new Date(now);
  midnight.setHours(choice === "Tonight" ? 24 : 48, 0, 0, 0);
  try {
    return durationForCase(false, midnight.getTime() - Math.floor(now));
  } catch {
    // A real case can no longer fit before midnight.
    return;
  }
}
