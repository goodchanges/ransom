import { ConvexError, v } from "convex/values";
import { proofExpiresAt } from "./lib/story";
import { internal } from "./_generated/api";
import { env, internalMutation, type MutationCtx } from "./_generated/server";

export const day = 86_400_000;
const minute = 60_000;

export async function digest(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}

// The indexed read and increment are one transaction, including the first
// reservation when there is no row yet. Convex retries a concurrent writer.
async function reserve(ctx: MutationCtx, key: string, limit: number, period: number) {
  const window = Math.floor(Date.now() / period);
  const row = await ctx.db.query("usage").withIndex("by_key", q => q.eq("key", key)).unique();
  const used = row?.window === window ? row.count : 0;
  if (used >= limit) return false;
  const count = used + 1;
  if (row) await ctx.db.patch(row._id, { window, count });
  const id = row?._id ?? await ctx.db.insert("usage", { key, window, count });
  if (period === minute && !used) {
    await ctx.scheduler.runAt((window + 1) * minute, internal.usage.clearMinute, { id });
  }
  return true;
}

export const clearMinute = internalMutation({
  args: { id: v.id("usage") },
  handler: async (ctx, { id }) => {
    const row = await ctx.db.get(id);
    if (row?.key.startsWith("minute:") && row.window < Math.floor(Date.now() / minute)) {
      await ctx.db.delete(id);
    }
  },
});

// Only internal Telegram workers supply a hash. A shared webhook IP must
// never stand in for the individual people using the bot.
export async function throttle(ctx: MutationCtx, operation: "create" | "upload" | "proof", chatHash?: string) {
  const visitor = chatHash === undefined
    ? await digest((await ctx.meta.getRequestMetadata()).ip ?? "unknown")
    : "telegram:" + chatHash;
  const key = `minute:${operation}:${visitor}`;
  const limits = { create: 10, upload: 4, proof: 12 };
  if (!await reserve(ctx, key, limits[operation], minute)
      || (chatHash !== undefined && !await reserve(ctx, "minute:telegram:all", 60, minute))) {
    throw new ConvexError("Too many requests. Try again next minute.");
  }
}

// Commit before JPEG validation so a failed web upload still counts. Telegram
// reserves its own upload in the chat transaction before downloading the file.
export const reserveToyUpload = internalMutation({
  args: {},
  handler: ctx => throttle(ctx, "upload"),
});

export const reserveDaily = internalMutation({
  args: { service: v.string(), limit: v.number() },
  returns: v.boolean(),
  handler: async (ctx, { service, limit }): Promise<boolean> => {
    if (!/^[a-z][a-z0-9_-]{0,47}$/.test(service) || !Number.isSafeInteger(limit) || limit < 0) {
      throw new Error("Invalid daily allowance.");
    }
    return reserve(ctx, "daily:" + service, limit, day);
  },
});

// Omitted limits use conservative defaults. An invalid setting disables
// requests instead of silently opening a larger budget.
function limit(raw: string | undefined, fallback: number, maximum: number): number {
  if (raw === undefined) return fallback;
  return /^(0|[1-9]\d?)$/.test(raw) && Number(raw) <= maximum ? Number(raw) : 0;
}

export const clearVisitor = internalMutation({
  args: { id: v.id("usage") },
  handler: async (ctx, { id }) => {
    const row = await ctx.db.get(id);
    if (row?.key.startsWith("visitor:") && row.window < Math.floor(Date.now() / day)) {
      await ctx.db.delete(id);
    }
  },
});

// Reserve the daily and rolling allowances together. A wait is advisory:
// another visitor may take the slot, so the caller must reserve again.
type Reservation = "reserved" | "asleep" | "busy" | { retryAt: number };
const maxPerMinute = 3;

export const reserveVision = internalMutation({
  args: {
    proof: v.optional(v.object({ caseId: v.id("cases"), checkId: v.string() })),
    reserveBy: v.optional(v.number()),
    chatHash: v.optional(v.string()),
    toy: v.optional(v.object({ channelId: v.id("channels"), requestId: v.string() })),
  },
  handler: async (ctx, { proof, reserveBy, chatHash, toy }): Promise<Reservation> => {
    const now = Date.now();
    if (reserveBy !== undefined && now > reserveBy) return "busy";
    if (toy) {
      const channel = await ctx.db.get(toy.channelId);
      if (channel?.pendingId !== toy.requestId || (channel.pendingUntil ?? 0) <= now) return "busy";
    }
    if (proof) {
      const row = await ctx.db.get(proof.caseId);
      const pending = row?.story.pendingProof;
      // The case deadline may pass while a valid on-time submission waits.
      if (!pending || pending.id !== proof.checkId || now >= proofExpiresAt(pending.submittedAt)) return "busy";
    }
    const daily = limit(env.GROQ_DAILY_LIMIT, 60, 99);
    const perMinute = limit(env.GROQ_MINUTE_LIMIT, maxPerMinute, maxPerMinute);
    const perVisitor = Math.min(limit(env.GROQ_VISITOR_DAILY_LIMIT, 15, 99), Math.max(1, daily - 1));
    if (!daily || !perVisitor) return "asleep";

    const window = Math.floor(now / day);
    const source = chatHash === undefined
      ? (await ctx.meta.getRequestMetadata()).ip ?? "unknown"
      : "telegram:" + chatHash;
    const key = "visitor:groq:" + await digest(window + ":" + source);
    const visitor = await ctx.db.query("usage").withIndex("by_key", q => q.eq("key", key)).unique();
    if (visitor && visitor.count >= perVisitor) return "asleep";
    const total = await ctx.db.query("usage").withIndex("by_key", q => q.eq("key", "daily:groq")).unique();
    const used = total?.window === window ? total.count : 0;
    if (used >= daily) return "asleep";
    if (!perMinute) return "busy";

    const slots = await ctx.db.query("usage").withIndex("by_key", q => q.eq("key", "rolling:groq")).take(maxPerMinute);
    const active = slots.filter(slot => slot.window > now - minute).sort((a, b) => a.window - b.window);
    if (active.length >= perMinute) {
      // Lowering the setting can leave more active slots than the new limit.
      return { retryAt: active[active.length - perMinute]!.window + minute };
    }

    // Groq's 8k/min header had only 2,400 tokens left after a toy and a
    // proof in quick succession. Spread a third call over at least 20s.
    if (active.length === 2) {
      const retryAt = active[0]!.window + 20_000;
      if (retryAt > now) return { retryAt };
    }

    if (total) await ctx.db.patch(total._id, { window, count: used + 1 });
    else await ctx.db.insert("usage", { key: "daily:groq", window, count: 1 });
    const free = slots.find(slot => slot.window <= now - minute);
    if (free) await ctx.db.patch(free._id, { window: now });
    else await ctx.db.insert("usage", { key: "rolling:groq", window: now, count: 1 });

    if (visitor) await ctx.db.patch(visitor._id, { count: visitor.count + 1 });
    else {
      const id = await ctx.db.insert("usage", { key, window, count: 1 });
      await ctx.scheduler.runAt((window + 1) * day, internal.usage.clearVisitor, { id });
    }
    return "reserved";
  },
});
