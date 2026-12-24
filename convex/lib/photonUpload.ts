import type { PhotonComponent } from "@photon-ai/convex";
import { env } from "../_generated/server";

type SendContent = Parameters<PhotonComponent["sendMessage"]>[1]["content"];

export function pictureContent(attachmentId: string, text: string) {
  return {
    type: "attachment", attachmentId,
    metadata: { caption: { format: "plain", text } },
  } satisfies SendContent;
}

// Only pass a cleaned, approved toy. Photon requires multipart/related with
// JSON first and the exact JPEG bytes second. FormData would use form-data.
export async function uploadPicture(jpeg: Blob): Promise<string | null> {
  const project = env.PHOTON_PROJECT_ID;
  const key = env.PHOTON_API_KEY;
  if (!project || !key || jpeg.type !== "image/jpeg" || !jpeg.size || jpeg.size > 1024 * 1024) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const boundary = "ransom-" + crypto.randomUUID();
    const metadata = { contentType: jpeg.type, sizeBytes: jpeg.size, filename: "toy.jpg" };
    const body = new Blob([
      `--${boundary}\r\nContent-Type: application/json\r\n\r\n`,
      JSON.stringify(metadata),
      `\r\n--${boundary}\r\nContent-Type: image/jpeg\r\n\r\n`,
      jpeg,
      `\r\n--${boundary}--\r\n`,
    ]);
    const response = await fetch(`https://api.photon.codes/v1/projects/${encodeURIComponent(project)}/attachments`, {
      method: "POST", redirect: "error", signal: controller.signal,
      headers: {
        Authorization: `Bearer ${key}`, "Photon-Version": "2026-07-01",
        "Content-Type": `multipart/related; boundary=${boundary}`, "Content-Length": String(body.size),
      },
      body: await body.arrayBuffer(),
    });
    if (!response.ok) return null;
    const result = await response.json();
    if (result?.projectId !== project || result.contentType !== jpeg.type ||
        result.sizeBytes !== jpeg.size || typeof result.id !== "string" ||
        !/^pho_att_[0-7][0-9a-hjkmnp-tv-z]{25}$/.test(result.id)) return null;
    return result.id;
  } catch {
    // The caller can still send a plain note. Do not expose upstream details.
    return null;
  } finally {
    clearTimeout(timer);
  }
}
