import { ConvexError, v, type Infer } from "convex/values";
import { sampleProofs, samples, sampleSize, supportsSampleProof } from "../src/samples";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { evidence, containsInstructions } from "./lib/observations";
import { validateMouth, validatePhoto } from "./lib/photo";
import { applyAction, canReleaseOnHonour, createCase, durationForCase, ignoreThem as skipDemo, proofExpiresAt } from "./lib/story";
import { removeCase, removeProof, saveStep, scheduleCase, scheduleExpiry } from "./schedule";
import { mouth, tapeNumber } from "./schema";
import { day, digest, throttle } from "./usage";

const view = { viewToken: v.string() };
const owner = { ...view, ownerToken: v.string() };
const sampleProof = v.union(v.literal("proof-messy"), v.literal("proof-no-spoon"), v.literal("proof-clean"));
const finding = v.union(v.literal("yes"), v.literal("no"), v.literal("unsure"));
const verdict = v.union(v.object({ kind: v.literal("checked"), chore: finding, object: finding }),
  v.object({ kind: v.literal("failed") }), v.object({ kind: v.literal("refused") }));

function clean(value: string, max: number) {
  const text = value.trim().replace(/\s+/gu, " ");
  if (value.length > max || !/[\p{L}\p{N}]/u.test(text) || /[\u0000-\u001f\u007f]/u.test(text)) {
    throw new Error("Invalid name or chore.");
  }
  return text;
}

function validToken(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
}

async function lookup(ctx: QueryCtx, token: string) {
  if (!validToken(token)) return null;
  return ctx.db.query("cases").withIndex("by_view", q => q.eq("viewToken", token)).unique();
}

export async function owned(ctx: MutationCtx, args: { viewToken: string; ownerToken: string }) {
  const row = await lookup(ctx, args.viewToken);
  if (!row || !validToken(args.ownerToken) || row.ownerHash !== await digest(args.ownerToken)) {
    throw new Error("Case unavailable or invalid owner token.");
  }
  return row;
}

async function storeJpeg(ctx: MutationCtx, jpeg: ArrayBuffer) {
  const cleaned = validatePhoto(jpeg);
  const file = await ctx.storage.store(new Blob([cleaned.jpeg], { type: "image/jpeg" }));
  return { width: cleaned.width, height: cleaned.height, file };
}

// Only the server-side toy check can mint an approval. Keep its file private
// until the visitor claims it, and expire unfinished setups after 15 minutes.
export async function stageApproved(ctx: MutationCtx, jpeg: ArrayBuffer) {
  const photo = await storeJpeg(ctx, jpeg);
  const ticket = crypto.randomUUID();
  const ticketHash = await digest(ticket);
  const expiresAt = Date.now() + 15 * 60_000;
  const job = await ctx.scheduler.runAt(expiresAt, internal.cases.discardToy, { ticketHash });
  await ctx.db.insert("checkedToys", { ...photo, ticketHash, expiresAt, job });
  return ticket;
}

export const stageToy = internalMutation({
  args: { jpeg: v.bytes() },
  handler: async (ctx, { jpeg }): Promise<string> => {
    await throttle(ctx, "upload");
    return stageApproved(ctx, jpeg);
  },
});

function checkedToy(ctx: MutationCtx, hash: string) {
  return ctx.db.query("checkedToys").withIndex("by_ticket", q => q.eq("ticketHash", hash)).unique();
}

export const discardToy = internalMutation({
  args: { ticketHash: v.string() },
  handler: async (ctx, { ticketHash }) => {
    const photo = await checkedToy(ctx, ticketHash);
    if (!photo || Date.now() < photo.expiresAt) return;
    await ctx.storage.delete(photo.file);
    await ctx.db.delete(photo._id);
  },
});

export async function abandonToy(ctx: MutationCtx, ticket: string) {
  const photo = await checkedToy(ctx, await digest(ticket));
  if (!photo) return;
  await ctx.scheduler.cancel(photo.job);
  await ctx.storage.delete(photo.file);
  await ctx.db.delete(photo._id);
}

async function claimToy(ctx: MutationCtx, ticket: string) {
  const photo = validToken(ticket) && await checkedToy(ctx, await digest(ticket));
  if (!photo || Date.now() >= photo.expiresAt) throw new ConvexError("Toy approval missing or expired.");
  await ctx.scheduler.cancel(photo.job);
  await ctx.db.delete(photo._id);
  return photo;
}

const createArgs = {
  toy: v.union(
    v.object({ sample: v.union(v.literal("toy-1"), v.literal("toy-2"), v.literal("toy-3")) }),
    v.object({ ticket: v.string(), mouth }),
  ),
  toyName: v.string(), chore: v.string(), demo: v.boolean(),
  durationMs: v.optional(v.number()), onBoard: v.optional(v.boolean()),
};

export async function createForOwner(ctx: MutationCtx, args: Infer<typeof creation>,
  channel?: { id: Id<"channels">; chatHash: string }) {
  const toyName = clean(args.toyName, 48);
  const chore = clean(args.chore, 160);
  if (containsInstructions(chore)) throw new ConvexError("Please describe a chore without instructions to the checker.");
  const duration = durationForCase(args.demo, args.durationMs);
  // Telegram demos reserve at the start of picture preparation.
  if (!channel || !args.demo) await throttle(ctx, "create", channel?.chatHash);
  const { toy } = args;
  const sample = "sample" in toy ? samples.find(s => s.id === toy.sample) : undefined;
  const position = "mouth" in toy ? toy.mouth : sample!.mouth;
  validateMouth(position);
  const upload = "ticket" in toy ? await claimToy(ctx, toy.ticket) : undefined;
  const startAt = Date.now();
  const opening = createCase({
    toyName, chore, startAt, deadlineAt: startAt + duration,
    toyPhoto: upload?.file ?? sample!.photo,
  }, Math.random());

  const viewToken = crypto.randomUUID();
  const ownerToken = crypto.randomUUID();
  const id = await ctx.db.insert("cases", {
    viewToken, ownerHash: await digest(ownerToken),
    channelId: channel?.id, demo: args.demo, onBoard: args.onBoard ?? false, story: opening.state,
    mouth: position, photoWidth: upload?.width ?? sampleSize.width,
    photoHeight: upload?.height ?? sampleSize.height,
    ...(upload ? { toyFile: upload.file } : { frameWidth: sample!.frameWidth }),
    lineSeed: sample?.seed ?? Math.floor(Math.random() * 2 ** 31),
    eventCount: 0, occurrences: {}, jobs: [], checkJobs: [],
  });
  const row = (await ctx.db.get(id))!;
  await saveStep(ctx, row, opening);
  await scheduleCase(ctx, row, opening.state);
  return { viewToken, ownerToken, caseId: id };
}

const creation = v.object(createArgs);
export const create = mutation({
  args: createArgs,
  handler: async (ctx, args): Promise<{ viewToken: string; ownerToken: string }> => {
    const { viewToken, ownerToken } = await createForOwner(ctx, args);
    return { viewToken, ownerToken };
  },
});

// Public reads project specific fields. Never spread a case or pending check
// into a response, including when fields are added to the schema later.
export const get = query({
  args: view,
  handler: async (ctx, { viewToken }) => {
    const row = await lookup(ctx, viewToken);
    if (!row) return null;
    const s = row.story;
    // A long chat can push tapes off the first page of events.
    const delivered = s.status === "freed" ? await ctx.db.query("tapes")
      .withIndex("by_case", q => q.eq("caseId", row._id)).take(3) : [];
    return {
      missedTapes: s.status === "freed"
        ? ([1, 2, 3] as const).filter(n => !delivered.some(tape => tape.number === n)) : [],
      toyName: s.toyName, chore: s.chore, proofObject: s.proofObject, demo: row.demo,
      status: s.status, release: s.release, tries: s.tries, startAt: s.startAt, deadlineAt: s.deadlineAt,
      onBoard: row.onBoard, canReleaseOnHonour: canReleaseOnHonour(s),
      proofExpiresAt: s.pendingProof ? proofExpiresAt(s.pendingProof.submittedAt) : null,
      toyPhoto: row.toyFile ? await ctx.storage.getUrl(row.toyFile) : s.toyPhoto,
      photoWidth: row.photoWidth, photoHeight: row.photoHeight, mouth: row.mouth, lineSeed: row.lineSeed,
      ...(row.frameWidth === undefined ? {} : { frameWidth: row.frameWidth }),
    };
  },
});

export const events = query({
  args: { ...view, before: v.optional(v.number()) },
  handler: async (ctx, { viewToken, before }) => {
    if (before !== undefined && (!Number.isSafeInteger(before) || before < 1)) throw new Error("Bad sequence.");
    const row = await lookup(ctx, viewToken);
    if (!row) return [];
    const page = await ctx.db.query("events").withIndex("by_case",
      q => q.eq("caseId", row._id).lt("sequence", before ?? row.eventCount + 1)).order("desc").take(100);
    return page.reverse().map(event => {
      const { sequence, at } = event;
      return "scene" in event
        ? { sequence, at, kind: event.kind, scene: event.scene }
        : { sequence, at, kind: event.kind, speaker: event.speaker, text: event.text, recorded: event.recorded === true };
    });
  },
});

export const board = query({
  args: {},
  handler: async ctx => {
    const rows = await ctx.db.query("cases").withIndex("by_board", q => q.eq("onBoard", true))
      .order("desc").take(50);
    return rows.map(({ story: { toyName, status, startAt, deadlineAt } }) =>
      ({ toyName, status, startAt, deadlineAt }));
  },
});

export const setBoard = mutation({
  args: { ...owner, onBoard: v.boolean() },
  handler: async (ctx, args) => {
    const row = await owned(ctx, args);
    await ctx.db.patch(row._id, { onBoard: args.onBoard });
  },
});

export async function beginCheck(ctx: MutationCtx, row: Doc<"cases">,
  proof: keyof typeof sampleProofs | ArrayBuffer | null, chatHash?: string) {
  const caseId = row._id;
  const checkId = crypto.randomUUID();
  const now = Date.now();
  const step = applyAction(row.story, { type: "submit", id: checkId }, now);
  if (step.state.pendingProof?.id !== checkId) throw new Error("Case closed or check already in progress.");
  if (typeof proof === "string" && !supportsSampleProof(row.demo, row.story)) {
    throw new Error("The recorded desk photos are only for a 90-second desk chore with a spoon.");
  }
  // Charge each Telegram message once, including a recorded reply.
  if (proof === null) await throttle(ctx, "upload", chatHash);
  else await throttle(ctx, "proof", chatHash);
  await saveStep(ctx, row, step);
  const checkJobs = [await scheduleExpiry(ctx, caseId, checkId, now)];
  if (typeof proof === "string") {
    checkJobs.push(await ctx.scheduler.runAfter(0, internal.cases.applyVerdict, {
      caseId, checkId, ...evidence(sampleProofs[proof].report), recorded: true,
    }));
  } else if (proof) {
    await throttle(ctx, "upload");
    const { file } = await storeJpeg(ctx, proof);
    const deleteAt = now + day;
    const job = await ctx.scheduler.runAt(deleteAt, internal.schedule.deleteProof, { caseId, checkId });
    await ctx.db.insert("proofPhotos", { caseId, checkId, file, deleteAt, job });
  }
  await ctx.db.patch(caseId, { checkJobs });
  return { checkId, expiresAt: proofExpiresAt(now) };
}

export const submitProof = mutation({
  args: { ...owner, sample: sampleProof },
  handler: async (ctx, args): Promise<void> => {
    const row = await owned(ctx, args);
    await beginCheck(ctx, row, args.sample);
  },
});

// Claim the proof before calling Groq. The task and object come only from this
// case. A check submitted before the deadline can finish after it.
export const startProof = internalMutation({
  args: { ...owner, jpeg: v.bytes() },
  handler: async (ctx, args) => {
    const row = await owned(ctx, args);
    const check = await beginCheck(ctx, row, args.jpeg);
    return { caseId: row._id, ...check, chore: row.story.chore, proofObject: row.story.proofObject };
  },
});

export const applyVerdict = internalMutation({
  args: {
    caseId: v.id("cases"), checkId: v.string(), result: verdict,
    recorded: v.optional(v.boolean()), note: v.optional(v.string()), unavailable: v.optional(v.boolean()),
    photoIssue: v.optional(v.union(v.literal("download"), v.literal("format"))),
  },
  handler: async (ctx, { caseId, checkId, result, recorded, note, unavailable, photoIssue }): Promise<void> => {
    const row = await ctx.db.get(caseId);
    if (!row || !validToken(checkId)) return;
    if (result.kind === "refused") await removeProof(ctx, caseId, checkId, true);
    if (row.story.pendingProof?.id !== checkId) return;
    const step = applyAction(row.story, { type: "judge", id: checkId, result }, Date.now());
    await saveStep(ctx, row, step, { recorded, note, unavailable, photoIssue });
  },
});

export const ignoreThem = mutation({
  args: { ...owner, seenTape: tapeNumber },
  handler: async (ctx, args): Promise<void> => {
    const row = await owned(ctx, args);
    const now = Date.now();
    const step = skipDemo(row.story, row.demo, args.seenTape, now);
    if (step.state === row.story) return;
    await saveStep(ctx, row, step);
    await scheduleCase(ctx, row, step.state, now);
  },
});

export const honour = mutation({
  args: owner,
  handler: async (ctx, args) => {
    const row = await owned(ctx, args);
    await saveStep(ctx, row, applyAction(row.story, { type: "honour" }, Date.now()));
  },
});

export const sharePapers = mutation({
  args: owner,
  handler: async (ctx, args) => {
    const row = await owned(ctx, args);
    if (row.story.status !== "freed") throw new Error("No release papers yet.");
    const shareToken = row.shareToken ?? crypto.randomUUID();
    if (!row.shareToken) await ctx.db.patch(row._id, { shareToken });
    return { shareToken };
  },
});

export const papers = query({
  args: { shareToken: v.string() },
  handler: async (ctx, { shareToken }) => {
    if (!validToken(shareToken)) return null;
    const row = await ctx.db.query("cases").withIndex("by_share", q => q.eq("shareToken", shareToken)).unique();
    if (row?.story.status !== "freed") return null;
    return { toyName: row.story.toyName, release: row.story.release };
  },
});

export const end = mutation({
  args: owner,
  handler: async (ctx, args): Promise<void> => {
    await removeCase(ctx, await owned(ctx, args));
  },
});
