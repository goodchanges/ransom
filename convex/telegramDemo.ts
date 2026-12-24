import { v } from "convex/values";
import { samples } from "../src/samples";
import { internal } from "./_generated/api";
import { env, internalAction, internalMutation, type MutationCtx } from "./_generated/server";
import { createForOwner } from "./cases";
import { uploadPicture } from "./lib/photonUpload";
import { validatePhoto } from "./lib/photo";
import { cancelPending } from "./schedule";
import { demoDelay } from "./telegramDelivery";
import { digest, throttle } from "./usage";

const teddy = samples.find(s => s.id === "toy-2")!;
const channelId = v.id("channels");

// A fresh channel ID is the claim for this preparation. STOP or NEW deletes
// it, so an old upload can never open a game in a replacement chat.
export async function prepareDemo(ctx: MutationCtx, telegramId: string, lastSend?: string) {
  await throttle(ctx, "create", await digest(telegramId));
  const channelId = await ctx.db.insert("channels", { telegramId, step: "preparing", lastSend });
  const photoJob = await ctx.scheduler.runAfter(0, internal.telegramDemo.prepare, { channelId });
  // If the action stalls or dies, start with text and the tape link.
  const expiryJob = await ctx.scheduler.runAfter(15_000, internal.telegramDemo.start, { channelId });
  await ctx.db.patch(channelId, { photoJob, expiryJob });
}

export const prepare = internalAction({
  args: { channelId },
  handler: async (ctx, args): Promise<void> => {
    let picture: string | undefined;
    try {
      // Only the fixed bundled sample, never a player-supplied URL.
      const response = await fetch(env.CONVEX_SITE_URL + teddy.photo, { redirect: "error" });
      if (response.ok) {
        const { jpeg } = validatePhoto(await response.arrayBuffer());
        picture = await uploadPicture(new Blob([jpeg], { type: "image/jpeg" })) ?? undefined;
      }
    } catch {
      // As with a regular case, the text and link remain playable.
    }
    await ctx.runMutation(internal.telegramDemo.start, { ...args, picture });
  },
});

export const start = internalMutation({
  args: { channelId, picture: v.optional(v.string()) },
  handler: async (ctx, { channelId, picture }): Promise<void> => {
    const chat = await ctx.db.get(channelId);
    if (chat?.step !== "preparing") return;
    if (chat.expiryJob) await cancelPending(ctx, [chat.expiryJob]);
    if (chat.photoJob) await cancelPending(ctx, [chat.photoJob]);
    const delay = await demoDelay(ctx, chat);
    if (delay) {
      const expiryJob = await ctx.scheduler.runAfter(delay, internal.telegramDemo.start, { channelId, picture });
      await ctx.db.patch(channelId, { expiryJob, photoJob: undefined });
      return;
    }
    const { caseId, ownerToken } = await createForOwner(ctx, {
      demo: true, toy: { sample: teddy.id }, toyName: teddy.name, chore: "Clean my desk",
    }, { id: channelId, chatHash: await digest(chat.telegramId) });
    await ctx.db.replace(channelId, {
      telegramId: chat.telegramId, step: "active", caseId, ownerToken, demoPicture: picture,
    });
  },
});
