import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { lineEvents } from "./lib/lines";
import { proofObjects } from "./lib/story";

export const mouth = v.object({ x: v.number(), y: v.number(), width: v.number() });
export const tapeNumber = v.union(v.literal(1), v.literal(2), v.literal(3));
const job = v.id("_scheduled_functions");
const caseId = v.id("cases");
const event = { caseId, sequence: v.number(), at: v.number(), delivery: v.optional(job) };
const line = {
  speaker: v.union(v.literal("Boss"), v.literal("Kevin"), v.literal("Toy")), text: v.string(),
};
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
    story, channelId: v.optional(v.id("channels")), demo: v.boolean(), onBoard: v.boolean(),
    viewToken: v.string(), ownerHash: v.string(), shareToken: v.optional(v.string()),
    toyFile: v.optional(v.id("_storage")), photoWidth: v.number(), photoHeight: v.number(),
    mouth, frameWidth: v.optional(v.number()), lineSeed: v.number(),
    eventCount: v.number(), occurrences: v.record(v.string(), v.number()),
    jobs: v.array(job), checkJobs: v.array(job),
  }).index("by_view", ["viewToken"]).index("by_share", ["shareToken"]).index("by_board", ["onBoard"]),

  events: defineTable(v.union(
    v.object({ ...event, kind: v.union(...lineEvents.map(kind => v.literal(kind))), ...line, recorded: v.optional(v.boolean()) }),
    v.object({
      ...event, kind: v.union(v.literal("tape1"), v.literal("tape2"), v.literal("tape3")),
      scene: v.array(v.object(line)),
    }),
  )).index("by_case", ["caseId", "sequence"]),

  tapes: defineTable({ caseId, number: tapeNumber, eventId: v.id("events") })
    .index("by_case", ["caseId", "number"]),
  // Only the verified webhook can create a chat. Credentials are server-only.
  channels: defineTable({
    telegramId: v.string(), caseId: v.optional(caseId), ownerToken: v.optional(v.string()),
    step: v.optional(v.union(...(["toy", "name", "chore", "deadline", "zone", "preparing", "active", "declined"] as const)
      .map(step => v.literal(step)))),
    demoPicture: v.optional(v.string()), lastSend: v.optional(v.string()), lastSequence: v.optional(v.number()),
    ticket: v.optional(v.string()), mouth: v.optional(mouth), toyName: v.optional(v.string()),
    chore: v.optional(v.string()), localTime: v.optional(v.string()),
    pendingId: v.optional(v.string()), pendingUntil: v.optional(v.number()),
    attempt: v.optional(v.number()), photoJob: v.optional(job), expiryJob: v.optional(job), setupUntil: v.optional(v.number()), toyJob: v.optional(job),
  }).index("by_case", ["caseId"]).index("by_chat", ["telegramId"]),

  telegramStarts: defineTable({ hash: v.string(), expiresAt: v.number() }).index("by_hash", ["hash"]),
  telegramReceipts: defineTable({ hash: v.string() }).index("by_hash", ["hash"]),

  checkedToys: defineTable({
    ticketHash: v.string(), file: v.id("_storage"), width: v.number(), height: v.number(),
    expiresAt: v.number(), job,
  }).index("by_ticket", ["ticketHash"]),

  proofPhotos: defineTable({
    caseId, checkId: v.string(), file: v.id("_storage"), deleteAt: v.number(), job,
  }).index("by_case", ["caseId", "checkId"]),

  usage: defineTable({ key: v.string(), window: v.number(), count: v.number() })
    .index("by_key", ["key"]),
});
