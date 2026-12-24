import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { namePrompt, setupTimer } from "./agent";
import { stageApproved } from "./cases";
import { asleep, lostGlasses } from "./lib/lines";
import { telegramAsleep } from "./lib/telegramLines";
import { photon } from "./photon";
import { cancelPending } from "./schedule";
import { mouth } from "./schema";
import { digest } from "./usage";

const request = { channelId: v.id("channels"), requestId: v.string() };

// A delivery retry and a duplicate worker must never run the same attempt.
export const claim = internalMutation({
  args: { ...request, attempt: v.number() },
  handler: async (ctx, { channelId, requestId, attempt }) => {
    const chat = await ctx.db.get(channelId);
    if (!chat || chat.pendingId !== requestId || !chat.pendingUntil || chat.pendingUntil <= Date.now()
        || (chat.attempt ?? 0) !== attempt) return null;
    await ctx.db.patch(channelId, { attempt: -1 });
    const chatHash = await digest(chat.telegramId);
    if (!chat.caseId) return { chatHash, expiresAt: chat.pendingUntil, check: null };
    const row = await ctx.db.get(chat.caseId);
    if (!row || row.channelId !== channelId || row.story.pendingProof?.id !== requestId) return null;
    return { chatHash, expiresAt: chat.pendingUntil, check: {
      caseId: row._id, checkId: requestId, expiresAt: chat.pendingUntil,
      chore: row.story.chore, proofObject: row.story.proofObject,
    } };
  },
});

export const retry = internalMutation({
  args: { ...request, attachmentId: v.string(), attempt: v.number(), delayMs: v.number() },
  handler: async (ctx, { delayMs, ...args }): Promise<boolean> => {
    const chat = await ctx.db.get(args.channelId);
    if (chat?.pendingId !== args.requestId || chat.attempt !== -1 ||
        args.attempt > 2 || Date.now() + delayMs >= (chat.pendingUntil ?? 0)) return false;
    const photoJob = await ctx.scheduler.runAfter(delayMs, internal.telegramWorker.processPhoto, args);
    await ctx.db.patch(chat._id, { photoJob, attempt: args.attempt });
    return true;
  },
});

async function release(ctx: MutationCtx, chat: Doc<"channels">, text: string) {
  if (chat.photoJob) await cancelPending(ctx, [chat.photoJob]);
  if (chat.toyJob) await cancelPending(ctx, [chat.toyJob]);
  await ctx.db.patch(chat._id, {
    pendingId: undefined, pendingUntil: undefined, photoJob: undefined, toyJob: undefined, attempt: undefined,
  });
  await photon.sendMessage(ctx, { spaceId: chat.telegramId, content: { type: "text", format: "plain", text } });
}

export const finishToy = internalMutation({
  args: { ...request, result: v.union(
    v.object({ ok: v.literal(false), message: v.string() }),
    v.object({ ok: v.literal(true), suggestedName: v.string(), mouth, jpeg: v.bytes() }),
  ) },
  handler: async (ctx, { channelId, requestId, result }): Promise<void> => {
    const chat = await ctx.db.get(channelId);
    if (chat?.step !== "toy" || chat.pendingId !== requestId || Date.now() >= (chat.pendingUntil ?? 0)) return;
    if (!result.ok) return release(ctx, chat, result.message === asleep ? telegramAsleep : result.message);
    const ticket = await stageApproved(ctx, result.jpeg);
    await setupTimer(ctx, chat);
    await ctx.db.patch(channelId, { step: "name", ticket, toyName: result.suggestedName, mouth: result.mouth });
    await release(ctx, chat, namePrompt(result.suggestedName));
  },
});

export const expireToy = internalMutation({
  args: request,
  handler: async (ctx, { channelId, requestId }) => {
    const chat = await ctx.db.get(channelId);
    if (chat?.step === "toy" && chat.pendingId === requestId && Date.now() >= (chat.pendingUntil ?? Infinity)) {
      await release(ctx, chat, lostGlasses);
    }
  },
});
