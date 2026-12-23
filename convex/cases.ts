import { v } from "convex/values";
import { sampleProofs, samples, sampleSize, supportsSampleProof } from "../src/samples";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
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

async function owned(ctx: MutationCtx, args: { viewToken: string; ownerToken: string }) {
  const row = await lookup(ctx, args.viewToken);
  if (!row || !validToken(args.ownerToken) || row.ownerHash !== await digest(args.ownerToken)) {
    throw new Error("Case unavailable or invalid owner token.");
  }
  return row;
}

async function storeJpeg(ctx: MutationCtx, jpeg: ArrayBuffer) {
  await throttle(ctx, "upload");
  const size = validatePhoto(jpeg);
  const file = await ctx.storage.store(new Blob([jpeg], { type: "image/jpeg" }));
  return { ...size, file };
}

export const create = mutation({
  args: {
    toy: v.union(
      v.object({ sample: v.union(v.literal("toy-1"), v.literal("toy-2"), v.literal("toy-3")) }),
      v.object({ jpeg: v.bytes(), mouth }),
    ),
    toyName: v.string(), chore: v.string(), demo: v.boolean(),
    durationMs: v.optional(v.number()), onBoard: v.optional(v.boolean()),
  },
  handler: async (ctx, args): Promise<{ viewToken: string; ownerToken: string }> => {
    const toyName = clean(args.toyName, 48);
    const chore = clean(args.chore, 160);
    const duration = durationForCase(args.demo, args.durationMs);
    await throttle(ctx, "create");
    const { toy } = args;
    const sample = "sample" in toy ? samples.find(s => s.id === toy.sample) : undefined;
    const position = "mouth" in toy ? toy.mouth : sample!.mouth;
    validateMouth(position);
    const upload = "jpeg" in toy ? await storeJpeg(ctx, toy.jpeg) : undefined;
    const startAt = Date.now();
    const opening = createCase({
      toyName, chore, startAt, deadlineAt: startAt + duration,
      toyPhoto: upload?.file ?? sample!.photo, sample: !!sample,
    }, Math.random());

    const viewToken = crypto.randomUUID();
    const ownerToken = crypto.randomUUID();
    const id = await ctx.db.insert("cases", {
      viewToken, ownerHash: await digest(ownerToken),
      demo: args.demo, onBoard: args.onBoard ?? false, story: opening.state,
      mouth: position, photoWidth: upload?.width ?? sampleSize.width,
      photoHeight: upload?.height ?? sampleSize.height,
      ...(upload ? { toyFile: upload.file } : { frameWidth: sample!.frameWidth }),
      lineSeed: sample?.seed ?? Math.floor(Math.random() * 2 ** 31),
      eventCount: 0, occurrences: {}, jobs: [], checkJobs: [],
    });
    const row = (await ctx.db.get(id))!;
    await saveStep(ctx, row, opening);
    await scheduleCase(ctx, row, opening.state);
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
        : { sequence, at, kind: event.kind, speaker: event.speaker, text: event.text };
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

async function beginCheck(ctx: MutationCtx, row: Doc<"cases">, proof: keyof typeof sampleProofs | ArrayBuffer) {
  const caseId = row._id;
  const checkId = crypto.randomUUID();
  const now = Date.now();
  const step = applyAction(row.story, { type: "submit", id: checkId }, now);
  if (step.state.pendingProof?.id !== checkId) throw new Error("Case closed or check already in progress.");
  await throttle(ctx, "proof");
  await saveStep(ctx, row, step);
  const checkJobs = [await scheduleExpiry(ctx, caseId, checkId, now)];
  if (typeof proof === "string") {
    checkJobs.push(await ctx.scheduler.runAfter(0, internal.cases.applyVerdict, {
      caseId, checkId, result: sampleProofs[proof].placeholder,
    }));
  } else {
    const { file } = await storeJpeg(ctx, proof);
    const deleteAt = now + day;
    const job = await ctx.scheduler.runAt(deleteAt, internal.schedule.deleteProof, { caseId, checkId });
    await ctx.db.insert("proofPhotos", { caseId, checkId, file, deleteAt, job });
  }
  await ctx.db.patch(caseId, { checkJobs });
  return checkId;
}

export const submitProof = mutation({
  args: { ...owner, sample: sampleProof },
  handler: async (ctx, args): Promise<void> => {
    const row = await owned(ctx, args);
    if (row.toyFile || !supportsSampleProof(row.story.chore)) {
      throw new Error("The bundled photos are only for a sample toy with the clean-desk chore.");
    }
    await beginCheck(ctx, row, args.sample);
  },
});

// Step 6 can start a real upload here. No public client can upload a proof
// or claim an outcome. Without a verdict this check simply expires.
export const startProof = internalMutation({
  args: { ...owner, jpeg: v.bytes() },
  handler: async (ctx, args): Promise<string> => beginCheck(ctx, await owned(ctx, args), args.jpeg),
});

export const applyVerdict = internalMutation({
  args: { caseId: v.id("cases"), checkId: v.string(), result: verdict },
  handler: async (ctx, { caseId, checkId, result }): Promise<void> => {
    const row = await ctx.db.get(caseId);
    if (!row || !validToken(checkId)) return;
    if (result.kind === "refused") await removeProof(ctx, caseId, checkId, true);
    if (row.story.pendingProof?.id !== checkId) return;
    await saveStep(ctx, row, applyAction(row.story, { type: "judge", id: checkId, result }, Date.now()));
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
