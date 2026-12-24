"use node";

import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { lostGlasses, photoProblems } from "./lib/lines";
import { downloadPhoto } from "./telegramPhoto";
import { checkTelegramProof, checkTelegramToy } from "./vision";

export const processPhoto = internalAction({
  args: { channelId: v.id("channels"), requestId: v.string(), attachmentId: v.string(), attempt: v.number() },
  handler: async (ctx, args): Promise<void> => {
    const { channelId, requestId, attachmentId, attempt } = args;
    const request = { channelId, requestId };
    const task = await ctx.runMutation(internal.telegramWork.claim, { ...request, attempt });
    if (!task) return;
    const { check, chatHash, expiresAt } = task;
    let photoIssue: keyof typeof photoProblems | undefined = "download";
    try {
      const photo = await downloadPhoto(attachmentId, attempt, check ? "proof" : "toy");
      if (photo.kind === "retry" && await ctx.runMutation(internal.telegramWork.retry, {
        ...args, attempt: attempt + 1, delayMs: photo.delayMs,
      })) return;
      if (photo.kind === "error") photoIssue = photo.issue;
      if (photo.kind === "ok") {
        if (check) {
          const result = await checkTelegramProof(ctx, photo.jpeg, chatHash, check);
          await ctx.runMutation(internal.cases.applyVerdict, { caseId: check.caseId, checkId: requestId, ...result });
        } else {
          const toy = await checkTelegramToy(ctx, photo.jpeg, chatHash, request, expiresAt);
          await ctx.runMutation(internal.telegramWork.finishToy, {
            ...request, result: toy.ok ? {
              ok: true, jpeg: photo.jpeg, suggestedName: toy.suggestedName, mouth: toy.mouth,
            } : toy,
          });
        }
        return;
      }
    } catch {
      photoIssue = undefined;
      // A failed download or check uses no try. Never log attachment details.
    }
    if (check) {
      await ctx.runMutation(internal.cases.applyVerdict, {
        caseId: check.caseId, checkId: requestId, result: { kind: "failed" },
        photoIssue,
      });
    } else {
      await ctx.runMutation(internal.telegramWork.finishToy, { ...request, result: { ok: false, message: photoIssue ? photoProblems[photoIssue] : lostGlasses } });
    }
  },
});
