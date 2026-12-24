import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { lineFor, tapeScene, type EvidenceLine } from "./lib/lines";
import { applyAction, applyDue, proofExpiresAt, storySchedule, type StoryCase } from "./lib/story";
import { tapeNumber } from "./schema";
import { day } from "./usage";

type Case = Doc<"cases">;
type Job = Id<"_scheduled_functions">;
const caseId = v.id("cases");
const clockAction = v.union(
  v.object({ type: v.literal("tape"), tape: tapeNumber }),
  v.object({ type: v.literal("aside") }), v.object({ type: v.literal("warning") }),
  v.object({ type: v.literal("deadline") }),
  v.object({ type: v.literal("expireProof"), id: v.string() }),
);

export async function cancelPending(ctx: MutationCtx, jobs: Job[]) {
  for (const id of jobs) {
    const job = await ctx.db.system.get("_scheduled_functions", id);
    if (job?.state.kind === "pending") await ctx.scheduler.cancel(id);
  }
}

// Persist one engine step and its ordered events in the same transaction.
// Sequence also breaks ties when multiple events land in the same millisecond.
export async function saveStep(ctx: MutationCtx, row: Case, step: ReturnType<typeof applyAction>, proof?: EvidenceLine) {
  if (step.state === row.story && !step.events.length) return;
  let { eventCount, checkJobs } = row;
  const occurrences = { ...row.occurrences };
  for (const kind of step.events) {
    const event = { caseId: row._id, sequence: ++eventCount, at: Date.now() };
    let eventId: Id<"events">;
    if (kind === "tape1" || kind === "tape2" || kind === "tape3") {
      const number = kind === "tape1" ? 1 : kind === "tape2" ? 2 : 3;
      const scene = [...tapeScene(row.lineSeed, number)];
      eventId = await ctx.db.insert("events", { ...event, kind, scene });
      await ctx.db.insert("tapes", { caseId: row._id, number, eventId });
    } else {
      const occurrence = occurrences[kind] ?? 0;
      // A check may produce two events, e.g. a rejection and an honour offer.
      // Only the verdict itself carries the observation or recording label.
      const detail = kind === "failed" ? { unavailable: proof?.unavailable ?? false, photoIssue: proof?.photoIssue } :
        kind === "joined" || kind === "honourOffered" ? undefined : proof;
      const line = lineFor(kind, step.state, row.lineSeed, occurrence, detail);
      occurrences[kind] = occurrence + 1;
      eventId = await ctx.db.insert("events", { ...event, kind, ...line, ...(detail?.recorded && kind !== "failed" ? { recorded: true } : {}) });
    }
    // The opening doubles as tape 1. An honour offer accompanies the second verdict.
    if (row.channelId && kind !== "tape1" && kind !== "honourOffered") {
      // The demo picture is ready before the clock starts. No network work
      // belongs on the timer path.
      const delivery = row.demo
        ? await ctx.scheduler.runAfter(0, internal.telegramDelivery.dispatch, { eventId })
        : await ctx.scheduler.runAfter(0, internal.telegramDelivery.deliver, { eventId });
      await ctx.db.patch(eventId, { delivery });
    }
  }
  if (row.story.pendingProof?.id !== step.state.pendingProof?.id) {
    if (row.story.pendingProof && step.events.includes("failed")) {
      await removeProof(ctx, row._id, row.story.pendingProof.id, true);
    }
    if (row.channelId && row.story.pendingProof) {
      const chat = await ctx.db.get(row.channelId);
      if (chat?.pendingId === row.story.pendingProof.id) {
        if (chat.photoJob) await cancelPending(ctx, [chat.photoJob]);
        await ctx.db.patch(chat._id, { pendingId: undefined, pendingUntil: undefined, attempt: undefined, photoJob: undefined });
      }
    }
    await cancelPending(ctx, checkJobs);
    checkJobs = [];
  }
  await ctx.db.patch(row._id, { story: step.state, eventCount, occurrences, checkJobs });
}

export const tick = internalMutation({
  args: { caseId, action: clockAction, startAt: v.optional(v.number()) },
  handler: async (ctx, args): Promise<void> => {
    const row = await ctx.db.get(args.caseId);
    if (!row || (args.startAt !== undefined && args.startAt !== row.story.startAt)) return;
    // A delayed timer can wake after another milestone. Deliver in story
    // order, keeping proof expiry tied to its own check ID and wall clock.
    const step = args.action.type === "expireProof" || args.startAt === undefined
      ? applyAction(row.story, args.action, Date.now())
      : applyDue(row.story, Date.now());
    await saveStep(ctx, row, step);
  },
});

// The story clock can move. The creation time of the database row cannot.
const cleanupAt = (row: Case) => Math.floor(row._creationTime) + day;

export async function scheduleCase(ctx: MutationCtx, row: Case, state: StoryCase, after = -Infinity) {
  await cancelPending(ctx, row.jobs);
  const caseId = row._id;
  const jobs: Job[] = [];
  if (state.status === "held") {
    for (const { at, action } of storySchedule(state)) {
      if (at <= after) continue;
      jobs.push(await ctx.scheduler.runAt(at, internal.schedule.tick, {
        caseId, action, startAt: state.startAt,
      }));
    }
  }
  if (row.demo) jobs.push(await ctx.scheduler.runAt(cleanupAt(row), internal.schedule.deleteDemo, { caseId }));
  else jobs.push(await ctx.scheduler.runAt(state.deadlineAt + 30 * day, internal.schedule.deleteReal, { caseId }));
  await ctx.db.patch(caseId, { jobs });
}

export function scheduleExpiry(ctx: MutationCtx, caseId: Id<"cases">, id: string, submittedAt: number) {
  return ctx.scheduler.runAt(proofExpiresAt(submittedAt), internal.schedule.tick,
    { caseId, action: { type: "expireProof", id } });
}

async function removePhoto(ctx: MutationCtx, photo: Doc<"proofPhotos">) {
  await cancelPending(ctx, [photo.job]);
  await ctx.storage.delete(photo.file);
  await ctx.db.delete(photo._id);
}

export async function removeProof(ctx: MutationCtx, id: Id<"cases">, checkId: string, immediate = false) {
  const photo = await ctx.db.query("proofPhotos").withIndex("by_case",
    q => q.eq("caseId", id).eq("checkId", checkId)).unique();
  if (photo && (immediate || Date.now() >= photo.deleteAt)) await removePhoto(ctx, photo);
}

export const deleteProof = internalMutation({
  args: { caseId, checkId: v.string() },
  handler: async (ctx, args): Promise<void> => {
    await removeProof(ctx, args.caseId, args.checkId);
  },
});

// Revoking the case first makes all reads and in-flight jobs harmless. Long
// histories are drained in bounded transactions without a scan of other cases.
async function clearChildren(ctx: MutationCtx, id: Id<"cases">) {
  const photos = await ctx.db.query("proofPhotos").withIndex("by_case", q => q.eq("caseId", id)).take(8);
  for (const photo of photos) await removePhoto(ctx, photo);
  let more = photos.length === 8;
  for (const table of ["events", "tapes", "channels"] as const) {
    const rows = await ctx.db.query(table).withIndex("by_case", q => q.eq("caseId", id)).take(100);
    for (const row of rows) {
      if ("delivery" in row && row.delivery) await cancelPending(ctx, [row.delivery]);
      if ("photoJob" in row && row.photoJob) await cancelPending(ctx, [row.photoJob]);
      await ctx.db.delete(row._id);
    }
    if (rows.length === 100) more = true;
  }
  if (more) await ctx.scheduler.runAfter(0, internal.schedule.drain, { caseId: id });
}

export const drain = internalMutation({
  args: { caseId },
  handler: async (ctx, { caseId }): Promise<void> => {
    if (!await ctx.db.get(caseId)) await clearChildren(ctx, caseId);
  },
});

export async function removeCase(ctx: MutationCtx, row: Case) {
  await cancelPending(ctx, [...row.jobs, ...row.checkJobs]);
  if (row.toyFile) await ctx.storage.delete(row.toyFile);
  await ctx.db.delete(row._id);
  await clearChildren(ctx, row._id);
}

export const deleteReal = internalMutation({
  args: { caseId },
  handler: async (ctx, { caseId }): Promise<void> => {
    const row = await ctx.db.get(caseId);
    if (row && !row.demo && Date.now() >= row.story.deadlineAt + 30 * day) await removeCase(ctx, row);
  },
});

export const deleteDemo = internalMutation({
  args: { caseId },
  handler: async (ctx, { caseId }): Promise<void> => {
    const row = await ctx.db.get(caseId);
    if (row?.demo && Date.now() >= cleanupAt(row)) await removeCase(ctx, row);
  },
});
