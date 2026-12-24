import { deskChoices } from "../src/samples";
import { prepareDemo } from "./telegramDemo";
import { demoChoices } from "./telegramDelivery";
import type { Turn } from "@photon-ai/convex";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { env, internalAction, internalMutation, mutation, type MutationCtx } from "./_generated/server";
import { abandonToy, beginCheck, createForOwner, owned } from "./cases";
import { containsInstructions } from "./lib/observations";
import { applyAction, canReleaseOnHonour, loyaltyAt, proofExpiresAt } from "./lib/story";
import { deadlinePrompt, parseDeadline, parseZone, zonePrompt } from "./lib/telegramTime";
import { photon, TELEGRAM_BOT_USERNAME } from "./photon";
import { cancelPending, removeCase, saveStep } from "./schedule";
import { day, digest, throttle } from "./usage";

const demoOffer = "No toy nearby? Reply DEMO for a 90-second game with Mr. Buttons.";
const intro = "This is a game. We accept chores only. Never money. STOP ends the game and deletes your case and photos.\n\n" +
  "Photos go to Groq for checks. Toys and objects only. No people, pets or private papers. " +
  "We delete refused photos immediately, unused toys after 15 minutes, proofs within 24 hours, demos after 24 hours " +
  "and real cases 30 days after the deadline. Photon keeps message records.\n\n" +
  "Send one photo of your toy. Kevin has cleared a chair.";
const help = "HELP for this note. STATUS for the case. HONOUR after two unsuccessful tries. " +
  "STOP ends the game and deletes your case and photos. Photon keeps message records.";
const preparing = "Kevin: just getting the blue blanket for Mr. Buttons.";
const stopped = "This game has ended. Your case and photos are deleted. Photon keeps message records. Send /start to play again.";
const waiting = "The Boss is finding his glasses.";
const plain = (text: string) => ({ type: "text", format: "plain", text }) as const;
type Chat = Doc<"channels">;
type Case = Doc<"cases">;

// This is a disposable invitation to a new conversation. It grants no case access.
export const startLink = mutation({
  args: {}, returns: v.string(),
  handler: async ctx => {
    await throttle(ctx, "create");
    const code = crypto.randomUUID().replaceAll("-", "").slice(0, 20);
    const expiresAt = Date.now() + 600_000;
    const id = await ctx.db.insert("telegramStarts", { hash: await digest(code), expiresAt });
    await ctx.scheduler.runAt(expiresAt, internal.agent.forget, { id });
    return `https://t.me/${TELEGRAM_BOT_USERNAME}?start=${code}`;
  },
});

export const forget = internalMutation({
  args: { id: v.union(v.id("telegramStarts"), v.id("telegramReceipts")) },
  handler: async (ctx, { id }) => {
    const row = await ctx.db.get(id);
    if (row && Date.now() >= ("expiresAt" in row ? row.expiresAt : Math.floor(row._creationTime) + day)) {
      await ctx.db.delete(id);
    }
  },
});

async function redeem(ctx: MutationCtx, code: string) {
  if (!/^[a-f0-9]{20}$/.test(code)) return false;
  const hash = await digest(code);
  const row = await ctx.db.query("telegramStarts").withIndex("by_hash", q => q.eq("hash", hash)).unique();
  if (!row) return false;
  await ctx.db.delete(row._id);
  return row.expiresAt > Date.now();
}

async function clearSetup(ctx: MutationCtx, chat: Chat) {
  if (chat.photoJob) await cancelPending(ctx, [chat.photoJob]);
  if (chat.toyJob) await cancelPending(ctx, [chat.toyJob]);
  if (chat.expiryJob) await cancelPending(ctx, [chat.expiryJob]);
  if (chat.ticket) await abandonToy(ctx, chat.ticket);
  await ctx.db.delete(chat._id);
}

export const expireSetup = internalMutation({
  args: { channelId: v.id("channels"), expiresAt: v.number() },
  handler: async (ctx, { channelId, expiresAt }) => {
    const chat = await ctx.db.get(channelId);
    if (chat && !chat.caseId && chat.setupUntil === expiresAt && Date.now() >= expiresAt) {
      await clearSetup(ctx, chat);
    }
  },
});

export async function setupTimer(ctx: MutationCtx, chat: Chat) {
  if (chat.expiryJob) await cancelPending(ctx, [chat.expiryJob]);
  const setupUntil = Date.now() + 900_000;
  const expiryJob = await ctx.scheduler.runAt(setupUntil, internal.agent.expireSetup, {
    channelId: chat._id, expiresAt: setupUntil,
  });
  await ctx.db.patch(chat._id, { setupUntil, expiryJob });
}

export function namePrompt(name: string) {
  return `Kevin: how about "${name}"? Reply YES or send a different name.`;
}

function prompt(chat: Chat) {
  if (chat.pendingId) return waiting;
  switch (chat.step) {
    case "preparing": return preparing;
    case "name": return chat.toyName ? namePrompt(chat.toyName) : "What is your toy's name?";
    case "chore": return "What chore will you do? Describe it in one short line.";
    case "deadline": return deadlinePrompt;
    case "zone": return zonePrompt;
    default: return "Send a toy photo. Objects only. No people, pets or papers.";
  }
}

function status(row: Case) {
  const s = row.story;
  const link = `${env.CONVEX_SITE_URL}/case/${row.viewToken}`;
  if (s.status === "freed") return `${s.toyName} is free. Send NEW or DEMO to replace this case.\n${link}`;
  const left = Math.max(0, Math.ceil((s.deadlineAt - Date.now()) / 60_000));
  const time = row.demo ? Math.max(0, Math.ceil((s.deadlineAt - Date.now()) / 1000)) + " sec" : left + " min";
  const clock = s.status === "joined" ? "Joined the gang. You can still win them back."
    : `Held. ${time} left. Loyalty ${Math.round(loyaltyAt(s, Date.now()))}%.`;
  const action = s.pendingProof ? waiting : `Send a photo with a ${s.proofObject}.`;
  return `${s.toyName}: ${clock}\n${s.chore}. ${action}${row.demo ? " Or reply 1, 2 or 3 for a recorded sample." : ""}${canReleaseOnHonour(s) ? " Or reply HONOUR." : ""}\n${link}`;
}

async function requestPhoto(ctx: MutationCtx, chat: Chat, row: Case | null, attachmentId: string) {
  const chatHash = await digest(chat.telegramId);
  if (!row) await throttle(ctx, "upload", chatHash);
  // Claim a proof at receipt, before any download, readiness retry or inference.
  const { checkId: requestId, expiresAt: pendingUntil } = row
    ? await beginCheck(ctx, row, null, chatHash)
    : { checkId: crypto.randomUUID(), expiresAt: proofExpiresAt(Date.now()) };
  const photoJob = await ctx.scheduler.runAfter(0, internal.telegramWorker.processPhoto, {
    channelId: chat._id, requestId, attachmentId, attempt: 0,
  });
  await ctx.db.patch(chat._id, { pendingId: requestId, pendingUntil, attempt: 0, photoJob });
  if (!row) {
    await setupTimer(ctx, chat);
    const toyJob = await ctx.scheduler.runAt(pendingUntil, internal.telegramWork.expireToy, { channelId: chat._id, requestId });
    await ctx.db.patch(chat._id, { toyJob });
  }
  return waiting;
}

// Normalise the command only. Keep punctuation, case and spaces in names
// and chores, and preserve the separator before a start code.
function commandText(text: string) {
  return text.trim().replace(/^\/\s*/u, "").replace(/[\s\p{P}]+$/u, "").replace(/\s+/gu, " ").toUpperCase();
}

const yes = /^(?:YES|OK|YEAH|YEP|OKAY|SURE)$/;
async function nextText(ctx: MutationCtx, chat: Chat, text: string, command: string) {
  const confirms = yes.test(command);
  if (chat.step === "name" && command === "NO") return "What name should we use instead? Send just the name.";
  if (chat.step === "name" && !confirms && /^(?:yes|ok|yeah|yep|okay|sure)[^\p{L}\p{M}\p{N}_]/iu.test(text)) {
    return "Reply YES on its own, or send just the name.";
  }
  if (!text || /[\p{Cc}\p{Cf}]/u.test(text) || !/[\p{L}\p{N}]/u.test(text)) return prompt(chat);
  if (chat.step === "name") {
    const toyName = confirms ? chat.toyName : text;
    if (!toyName || toyName.length > 48) return "Kevin needs a name of at most 48 characters.";
    await ctx.db.patch(chat._id, { step: "chore", toyName });
    return prompt({ ...chat, step: "chore" });
  }
  if (chat.step === "chore") {
    if (text.length > 160 || containsInstructions(text)) return "One chore, up to 160 characters. No instructions to the checker.";
    await ctx.db.patch(chat._id, { step: "deadline", chore: text });
    return deadlinePrompt;
  }
  if (chat.step !== "deadline" && chat.step !== "zone") return prompt(chat);
  const zone = chat.step === "zone" ? parseZone(text) : undefined;
  const choice = parseDeadline(zone ? chat.localTime ?? text : text, Date.now(), zone);
  if (chat.step === "zone" && !zone && choice.kind !== "ok") return zonePrompt;
  if (choice.kind === "zone") {
    await ctx.db.patch(chat._id, { step: "zone", localTime: text });
    return zonePrompt;
  }
  if (choice.kind === "error") {
    await ctx.db.patch(chat._id, { step: "deadline", localTime: undefined });
    return choice.message + "\n" + deadlinePrompt;
  }
  if (!chat.ticket || !chat.mouth || !chat.chore || !chat.toyName) throw new Error("Missing toy");
  const credentials = await createForOwner(ctx, {
    toy: { ticket: chat.ticket, mouth: chat.mouth }, toyName: chat.toyName, chore: chat.chore,
    demo: false, durationMs: choice.durationMs,
  }, { id: chat._id, chatHash: await digest(chat.telegramId) });
  if (chat.expiryJob) await cancelPending(ctx, [chat.expiryJob]);
  await ctx.db.replace(chat._id, {
    telegramId: chat.telegramId, step: "active", caseId: credentials.caseId, ownerToken: credentials.ownerToken,
  });
  return null; // saveStep queued the opening and the link to tape 1.
}

const incoming = {
  spaceId: v.string(), turnId: v.string(), messageId: v.string(), direct: v.boolean(),
  text: v.string(), attachmentId: v.optional(v.string()),
};

type Incoming = { spaceId: string; turnId: string; direct: boolean; text: string; attachmentId?: string };

async function welcome(ctx: MutationCtx, { spaceId, turnId }: Incoming, command: string) {
  const text = intro + (command === "HELP" ? "\n" + help : "") + "\n\n" + demoOffer;
  const sent = await photon.sendMessage(ctx, { spaceId, turnId, content: plain(text) });
  if (!sent.queued) throw new Error("Introduction was not queued");
  return sent.idempotencyKey;
}

async function advance(ctx: MutationCtx, input: Incoming) {
  const { spaceId, direct, text, attachmentId } = input;
  let chat = await ctx.db.query("channels").withIndex("by_chat", q => q.eq("telegramId", spaceId)).unique();
  if (!direct) {
    // Honour older refusals stored under the raw space ID too.
    if (chat) return null;
    const telegramId = "declined:" + await digest(spaceId);
    if (await ctx.db.query("channels").withIndex("by_chat", q => q.eq("telegramId", telegramId)).first()) return null;
    await ctx.db.insert("channels", { telegramId, step: "declined" });
    return "This is a game for private chats. Please message me directly.";
  }
  if (chat?.step === "declined") return null;
  if (chat?.setupUntil && Date.now() >= chat.setupUntil) {
    await clearSetup(ctx, chat);
    chat = null;
  }
  const normalized = commandText(text);
  const command = normalized.replaceAll(" ", "");
  const start = /^START(?: (\S+))?$/.exec(normalized);
  if (start?.[1] && !await redeem(ctx, start[1].toLowerCase())) {
    return chat ? null : intro + "\nThat invitation expired or was used. Send /start for a new game.\n\n" + demoOffer;
  }
  let row = chat?.caseId ? await ctx.db.get(chat.caseId) : null;
  if (row && chat) {
    if (row.channelId !== chat._id || !chat.ownerToken) throw new Error("Missing owner");
    row = await owned(ctx, { viewToken: row.viewToken, ownerToken: chat.ownerToken });
  }
  if (command === "DEMO") {
    if (chat?.step === "preparing") return null;
    if (row && row.story.status !== "freed") {
      if (row.demo && row.story.status === "joined") {
        return "Mr. Buttons joined the gang. Win him back with a clean desk and a spoon.\n\n" + demoChoices;
      }
      return row.demo ? "Mr. Buttons is already with us. Send STATUS for the case."
        : "One case at a time. Send STOP to end it first.";
    }
    if (row) await removeCase(ctx, row);
    else if (chat) await clearSetup(ctx, chat);
    // /start and DEMO may arrive almost together. Carry the pending
    // introduction across setup, or queue it now on a fresh private chat.
    const lastSend = chat ? chat.lastSend : await welcome(ctx, input, command);
    await prepareDemo(ctx, spaceId, lastSend);
    return null;
  }
  if (command === "STOP" || command === "NEW") {
    if (command === "NEW" && row && row.story.status !== "freed") return "One case at a time. Send STOP to end it first.";
    if (row) await removeCase(ctx, row);
    else if (chat) await clearSetup(ctx, chat);
    if (command === "STOP") return stopped;
    chat = null;
  }
  if (!chat) {
    const lastSend = await welcome(ctx, input, command);
    const id = await ctx.db.insert("channels", { telegramId: spaceId, step: "toy", lastSend });
    await setupTimer(ctx, (await ctx.db.get(id))!);
    return null;
  }
  if (command === "HELP") return help + "\n" + (row ? status(row) : prompt(chat));
  if (command === "STATUS" || command === "START" || start) return row ? status(row) : prompt(chat);
  if (chat.step === "preparing") return preparing;
  if (row?.story.status === "freed") return status(row);
  if (chat.pendingUntil && chat.pendingUntil > Date.now()) return waiting;
  if (/^[123]$/.test(command)) {
    if (!row?.demo) return row ? "Numbered photos are for DEMO only. Send a fresh proof photo."
      : "Numbered photos are for DEMO only. " + prompt(chat);
    if (row.story.pendingProof && Date.now() < proofExpiresAt(row.story.pendingProof.submittedAt)) return waiting;
    await beginCheck(ctx, row, deskChoices[Number(command) - 1]![0], await digest(spaceId));
    return null;
  }
  if (command === "HONOUR" && !row) return prompt(chat);
  if (row && command === "HONOUR") {
    const step = applyAction(row.story, { type: "honour" }, Date.now());
    await saveStep(ctx, row, step);
    return step.state.status === "freed" ? null : "Two unsuccessful tries first. Kevin keeps a tally.";
  }
  if (attachmentId) {
    if (chat.step !== "toy" && !row) return "Put the camera down for a moment. " + prompt(chat);
    return requestPhoto(ctx, chat, row, attachmentId);
  }
  return row ? status(row) : nextText(ctx, chat, text, command);
}

// One transaction claims the message, advances the conversation and enqueues
// its immediate response. Photon also deduplicates deliveries at ingestion.
export const handle = internalMutation({
  args: incoming,
  handler: async (ctx, args): Promise<string | null> => {
    const hash = await digest(JSON.stringify([args.spaceId, args.messageId]));
    if (await ctx.db.query("telegramReceipts").withIndex("by_hash", q => q.eq("hash", hash)).unique()) return null;
    const id = await ctx.db.insert("telegramReceipts", { hash });
    await ctx.scheduler.runAfter(day + 1, internal.agent.forget, { id });
    const reply = await advance(ctx, args);
    // STOP and group refusal must commit even if Photon cannot acknowledge them.
    if (reply === stopped || !args.direct) return reply;
    if (reply) await photon.sendMessage(ctx, { spaceId: args.spaceId, turnId: args.turnId, content: plain(reply) });
    return null;
  },
});

export const respond = internalAction({
  args: { spaceId: v.string(), turnId: v.string(), messages: v.array(v.any()), carried: v.array(v.any()) },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const { spaceId, turnId } = args;
    try {
      // Immediate mode is one message per turn. Handle grouped content as
      // one submission. A caption is never a command or a second reply.
      for (const message of (args as Turn).messages) {
        if (message?.platform !== "telegram" || !message.id || !message.space || !("kind" in message.space)
            || (message.space.id && message.space.id !== spaceId)) continue;
        const content = message.content;
        const parts = content.type === "group" && Array.isArray(content.parts) ? content.parts : [content];
        const photo = parts.find(part => part.type === "attachment");
        const text = photo ? "" : parts.find(part => part.type === "text")?.text ?? "";
        const ack = await ctx.runMutation(internal.agent.handle, {
          spaceId, turnId, messageId: message.id, direct: message.space.kind === "direct",
          text: text.trim(), attachmentId: photo?.attachmentId,
        });
        if (ack) await photon.sendMessage(ctx, { spaceId, turnId, content: plain(ack) }).catch(() => {
          // The deletion or refusal already committed. Do not retry it.
        });
      }
    } catch (error) {
      const busy = error instanceof Error && error.message.includes("Too many requests");
      await photon.sendMessage(ctx, { spaceId, turnId, content: plain(busy
        ? "Kevin needs a minute. Send that again next minute."
        : "The note didn't go through. Send STATUS to check your case.") });
    } finally {
      await photon.completeTurn(ctx, args);
    }
    return null;
  },
});
