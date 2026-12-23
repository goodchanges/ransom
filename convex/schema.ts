import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { proofObjects } from "./lib/story";

export const mouth = v.object({ x: v.number(), y: v.number(), width: v.number() });
export const tapeNumber = v.union(v.literal(1), v.literal(2), v.literal(3));
const job = v.id("_scheduled_functions");
const caseId = v.id("cases");
const fields = {
  toyName: v.string(), toyPhoto: v.string(), chore: v.string(),
  startAt: v.number(), deadlineAt: v.number(),
  proofObject: v.union(...proofObjects.map(object => v.literal(object))),
  tries: v.number(), lastTape: v.union(v.literal(0), tapeNumber),
  asideSent: v.boolean(), warningSent: v.boolean(),
};
const story = v.union(
  v.object({
    ...fields, status: v.union(v.literal("held"), v.literal("joined")), release: v.null(),
    pendingProof: v.union(v.null(), v.object({ id: v.string(), submittedAt: v.number() })),
  }),
  v.object({
    ...fields, status: v.literal("freed"), pendingProof: v.null(),
    release: v.union(v.literal("onTime"), v.literal("wonBack")),
  }),
);

export default defineSchema({
  cases: defineTable({
    story, demo: v.boolean(), onBoard: v.boolean(),
    viewToken: v.string(), ownerHash: v.string(), shareToken: v.optional(v.string()),
    toyFile: v.optional(v.id("_storage")), photoWidth: v.number(), photoHeight: v.number(),
    mouth, frameWidth: v.optional(v.number()), lineSeed: v.number(),
    eventCount: v.number(), occurrences: v.record(v.string(), v.number()),
    jobs: v.array(job), checkJobs: v.array(job),
  }).index("by_view", ["viewToken"]).index("by_share", ["shareToken"]).index("by_board", ["onBoard"]),

  events: defineTable({
    caseId, sequence: v.number(), at: v.number(), kind: v.string(),
    speaker: v.union(v.literal("Boss"), v.literal("Kevin"), v.literal("Toy")), text: v.string(),
  }).index("by_case", ["caseId", "sequence"]),

  tapes: defineTable({ caseId, number: tapeNumber, eventId: v.id("events") })
    .index("by_case", ["caseId", "number"]),
  channels: defineTable({ caseId, telegramId: v.string() }).index("by_case", ["caseId"]),

  proofPhotos: defineTable({
    caseId, checkId: v.string(), file: v.id("_storage"), deleteAt: v.number(), job,
  }).index("by_case", ["caseId", "checkId"]),

  usage: defineTable({ key: v.string(), window: v.number(), count: v.number() })
    .index("by_key", ["key"]),
});
