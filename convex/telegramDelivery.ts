import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { env, internalAction, internalMutation, internalQuery, type QueryCtx } from "./_generated/server";
import { pictureContent, uploadPicture } from "./lib/photonUpload";
import { canReleaseOnHonour } from "./lib/story";
import { photon } from "./photon";

const eventId = v.id("events");
type Event = Doc<"events">;

function ending(kind: Event["kind"]) {
  return kind === "accepted" || kind === "wonBack" || kind === "honourAccepted" || kind === "honourWonBack";
}

function withPicture(kind: Event["kind"]) {
  return kind === "opening" || kind === "tape2" || kind === "tape3" || kind === "joined" || ending(kind);
}

async function eligible(ctx: QueryCtx, id: Id<"events">, now: number) {
  const event = await ctx.db.get(id);
  if (!event?.delivery) return null;
  const row = await ctx.db.get(event.caseId);
  if (!row?.channelId) return null;
  const chat = await ctx.db.get(row.channelId);
  if (chat?.caseId !== row._id || chat.step !== "active") return null;
  const { kind } = event;
  const { status, deadlineAt } = row.story;
  if ((status === "freed") !== ending(kind)) return null;
  if (kind === "joined" && status !== "joined") return null;
  if ((kind === "aside" || kind === "warning" || kind === "opening" || "scene" in event)
      && (status !== "held" || now >= deadlineAt)) return null;
  return { row, event, spaceId: chat.telegramId };
}

function caption(row: Doc<"cases">, event: Event) {
  const link = `${env.CONVEX_SITE_URL}/case/${row.viewToken}`;
  if ("scene" in event) {
    const teaser = event.kind === "tape2" ? "Tape 2. Kevin forgot to stop filming."
      : "Tape 3. We may have lost control of the interview.";
    return `${teaser}\n${link}`;
  }
  if (event.kind === "opening") return `${event.text}\nWatch tape 1 here.\n${link}`;
  if (ending(event.kind)) return `${event.text}\n${link}\nSend NEW to delete this case and play again.`;
  if (event.kind === "joined") return `${event.text}\n${link}`;
  if (event.speaker === "Kevin") return event.text;
  return event.text + (canReleaseOnHonour(row.story) ? " Done the job? Reply HONOUR." : "");
}

// Fetch only the file ID for the upload. A slow upload cannot authorize a send.
export const prepare = internalQuery({
  args: { eventId, now: v.number() },
  handler: async (ctx, args) => {
    const current = await eligible(ctx, args.eventId, args.now);
    if (!current) return null;
    return { file: withPicture(current.event.kind) ? current.row.toyFile : undefined };
  },
});

// The final state check, claiming this event and Photon's outbox write all
// commit together. A concurrent STOP or verdict invalidates the read.
export const dispatch = internalMutation({
  args: { eventId, attachmentId: v.optional(v.string()) },
  handler: async (ctx, args): Promise<void> => {
    const current = await eligible(ctx, args.eventId, Date.now());
    if (!current) return;
    const { row, event, spaceId } = current;
    const text = caption(row, event);
    await ctx.db.patch(event._id, { delivery: undefined });
    await photon.sendMessage(ctx, { spaceId, content: args.attachmentId
      ? pictureContent(args.attachmentId, text) : { type: "text", format: "plain", text } });
  },
});

export const deliver = internalAction({
  args: { eventId },
  handler: async (ctx, args): Promise<void> => {
    const candidate = await ctx.runQuery(internal.telegramDelivery.prepare, { ...args, now: Date.now() });
    if (!candidate) return;
    let attachmentId: string | undefined;
    if (candidate.file) {
      try {
        const file = await ctx.storage.get(candidate.file);
        if (file) attachmentId = await uploadPicture(file) ?? undefined;
      } catch {
        // Keep the text and the tappable link if the upload is unavailable.
      }
    }
    await ctx.runMutation(internal.telegramDelivery.dispatch, { ...args, attachmentId });
  },
});
