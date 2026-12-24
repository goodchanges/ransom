import { deskChoices, verdictLine } from "../src/samples";
import { telegramVerdict } from "./lib/telegramLines";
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
  // After a bounded wait, a newer delivery may have overtaken this one.
  if (row.demo && event.sequence <= (chat.lastSequence ?? 0)) return null;
  const { kind } = event;
  const { status, deadlineAt } = row.story;
  if ((status === "freed") !== ending(kind)) return null;
  if (kind === "joined" && status !== "joined") return null;
  if ((kind === "aside" || kind === "warning" || kind === "opening" || "scene" in event)
      && (status !== "held" || now >= deadlineAt)) return null;
  return { row, event, chat };
}

export const demoChoices = "Reply 1, 2 or 3 for a recorded verdict.\n" +
  deskChoices.map(([, name], i) => `${i + 1}. ${name}`).join("\n");

function caption(row: Doc<"cases">, event: Event) {
  const link = `${env.CONVEX_SITE_URL}/case/${row.viewToken}`;
  if ("scene" in event) {
    const teaser = event.kind === "tape2" ? "Tape 2. Kevin forgot to stop filming."
      : "Tape 3. We may have lost control of the interview.";
    return `${teaser}\n${link}`;
  }
  if (event.kind === "opening") {
    const opening = `${event.text}\nWatch tape 1 here.\n${link}`;
    if (!row.demo) return opening;
    return opening + "\n\n90 seconds. " + demoChoices;
  }
  if (event.speaker === "Kevin") return `Kevin: ${event.text}`;
  const text = (event.recorded ? "Recorded verdict\n" : "") + telegramVerdict(verdictLine(event));
  if (ending(event.kind)) return `${text}\n${link}\nSend NEW or DEMO to replace this case.`;
  if (event.kind === "joined") return `${text}\n${link}` + (row.demo ? "\n\n" + demoChoices : "");
  return text + (canReleaseOnHonour(row.story) ? " Done the job? Reply HONOUR." : "");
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

// A demo waits for its introduction before starting the clock, and for
// earlier deliveries during play. Retries share the original time budget.
export async function demoDelay(ctx: QueryCtx, chat: Doc<"channels">, event?: Event) {
  const since = event?.at ?? Math.floor(chat._creationTime);
  const remaining = since + 10_000 - Date.now();
  if (remaining <= 0) return 0;
  const retry = Math.min(500, remaining);
  if (event) {
    const earlier = await ctx.db.query("events").withIndex("by_case", q => q.eq("caseId", event.caseId)
      .gt("sequence", chat.lastSequence ?? 0).lt("sequence", event.sequence))
      .filter(q => q.neq(q.field("delivery"), undefined)).first();
    if (earlier) return retry;
  }
  if (!chat.lastSend) return 0;
  const previous = (await photon.listOutbox(ctx, { spaceId: chat.telegramId, limit: 20 }))
    .find(m => m.idempotencyKey === chat.lastSend);
  return previous?.status === "pending" || previous?.status === "sending" ? retry : 0;
}

// The final state check, claiming this event and Photon's outbox write all
// commit together. A concurrent STOP or verdict invalidates the read.
export const dispatch = internalMutation({
  args: { eventId, attachmentId: v.optional(v.string()) },
  handler: async (ctx, args): Promise<void> => {
    const current = await eligible(ctx, args.eventId, Date.now());
    if (!current) {
      const stale = await ctx.db.get(args.eventId);
      if (stale?.delivery) await ctx.db.patch(stale._id, { delivery: undefined });
      return;
    }
    const { row, event, chat } = current;
    const spaceId = chat.telegramId;
    const delay = row.demo ? await demoDelay(ctx, chat, event) : 0;
    if (delay) {
      const delivery = await ctx.scheduler.runAfter(delay, internal.telegramDelivery.dispatch, args);
      await ctx.db.patch(event._id, { delivery });
      return;
    }
    const text = caption(row, event);
    const picture = withPicture(event.kind) ? chat.demoPicture ?? args.attachmentId : undefined;
    await ctx.db.patch(event._id, { delivery: undefined });
    const queued = await photon.sendMessage(ctx, { spaceId, content: picture
      ? pictureContent(picture, text) : { type: "text", format: "plain", text } });
    if (row.demo) await ctx.db.patch(chat._id, { lastSequence: event.sequence, lastSend: queued.idempotencyKey });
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
