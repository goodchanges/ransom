import type { Turn } from "@photon-ai/convex";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { env, internalAction, type ActionCtx } from "./_generated/server";
import { photon, TELEGRAM_BOT_USERNAME } from "./photon";

const plain = (text: string) => ({ type: "text", format: "plain", text }) as const;

export const respond = internalAction({
  args: { spaceId: v.string(), turnId: v.string(), messages: v.array(v.any()), carried: v.array(v.any()) },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const { spaceId, turnId } = args;
    try {
      // Photon immediate mode gives each received message its own turn.
      const [message] = (args as Turn).messages;
      if (message?.platform !== "telegram") return null;
      if (!("kind" in message.space) || message.space.kind !== "direct") return null;
      const content = message.content;
      const parts = content.type === "group" && Array.isArray(content.parts) ? content.parts : [content];
      const photo = parts.find(part => part.type === "attachment");
      const text = parts.find(part => part.type === "text")?.text;
      if (typeof photo?.attachmentId === "string") {
        await ctx.scheduler.runAfter(0, internal.agent.photo, {
          spaceId, attachmentId: photo.attachmentId, attempt: 0,
        });
      } else if (typeof text === "string") {
        const start = `https://t.me/${TELEGRAM_BOT_USERNAME}?start=TEST123`;
        const echo = `This is a game. Echo: ${text.slice(0, 3500)}`;
        const command = text.startsWith("/");
        await photon.sendMessage(ctx, {
          spaceId, turnId, content: plain(command ? echo : `${echo}\n\n${start}`),
        });
        if (!command) await ctx.scheduler.runAfter(60_000, internal.agent.followUp, { spaceId });
      }
      return null;
    } finally {
      await photon.completeTurn(ctx, args);
    }
  },
});

export const followUp = internalAction({
  args: { spaceId: v.string() },
  returns: v.null(),
  handler: async (ctx, { spaceId }) => {
    await photon.sendMessage(ctx, { spaceId, content: plain("i counted to sixty. twice, just in case.\nhttps://buildbreak.sh") });
    return null;
  },
});

const maxBytes = 8 * 1024 * 1024;

async function storeSample(ctx: ActionCtx, response: Response): Promise<string> {
  const refused = "Send a small JPEG or PNG of a toy or object.";
  if (Number(response.headers.get("content-length")) > maxBytes) return refused;
  const blob = await response.blob();
  if (!blob.size || blob.size > maxBytes) return refused;
  const bytes = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
  const jpeg = blob.type === "image/jpeg" && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const png = blob.type === "image/png" && [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => bytes[i] === b);
  if (!jpeg && !png) return refused;

  // Verify a real storage round trip without retaining or publishing a test image.
  const id = await ctx.storage.store(blob);
  try {
    const stored = await ctx.storage.get(id);
    if (!stored || stored.size !== blob.size) throw new Error("Storage check failed");
    return `Stored ${stored.type}, ${stored.size} bytes. Test copy deleted.`;
  } finally {
    await ctx.storage.delete(id);
  }
}

export const photo = internalAction({
  args: { spaceId: v.string(), attachmentId: v.string(), attempt: v.number() },
  returns: v.null(),
  handler: async (ctx, { spaceId, attachmentId, attempt }): Promise<null> => {
    const project = env.PHOTON_PROJECT_ID;
    const key = env.PHOTON_API_KEY;
    if (!project || !key) throw new Error("Photon credentials missing");
    let reply = "Photo test failed. Please try again.";
    try {
      const url = `https://api.photon.codes/v1/projects/${encodeURIComponent(project)}/attachments/${encodeURIComponent(attachmentId)}/content`;
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${key}`, "Photon-Version": "2026-07-01" },
        redirect: "error",
      });
      if (response.status === 409 && attempt < 2 && (await response.json()).code === "ATTACHMENT_NOT_READY") {
        const seconds = Number(response.headers.get("retry-after"));
        const delay = Number.isFinite(seconds) && seconds > 0 ? seconds : 5;
        await ctx.scheduler.runAfter(delay * 1000, internal.agent.photo, { spaceId, attachmentId, attempt: attempt + 1 });
        return null;
      }
      if (response.ok) reply = await storeSample(ctx, response);
      else reply = `Photon download failed (HTTP ${response.status}).`;
    } catch {
      // Never forward an error containing a request URL, credentials or a response body.
    }
    await photon.sendMessage(ctx, { spaceId, content: plain(`This is a game. ${reply}`) });
    return null;
  },
});
