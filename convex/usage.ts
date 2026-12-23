import { ConvexError, v } from "convex/values";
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

export async function throttle(ctx: MutationCtx, operation: "create" | "upload" | "proof") {
  const { ip } = await ctx.meta.getRequestMetadata();
  const key = `minute:${operation}:${await digest(ip ?? "unknown")}`;
  const limits = { create: 10, upload: 4, proof: 12 };
  if (!await reserve(ctx, key, limits[operation], minute)) {
    throw new ConvexError("Too many requests. Try again next minute.");
  }
}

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

export const reserveVision = internalMutation({
  args: {},
  returns: v.boolean(),
  handler: async (ctx): Promise<boolean> => {
    const daily = limit(env.GROQ_DAILY_LIMIT, 60, 99);
    const perMinute = limit(env.GROQ_MINUTE_LIMIT, 2, 2);
    const perVisitor = Math.min(limit(env.GROQ_VISITOR_DAILY_LIMIT, 15, 99), Math.max(1, daily - 1));
    if (!daily || !perMinute || !perVisitor) return false;

    const now = Date.now();
    const window = Math.floor(now / day);
    const { ip } = await ctx.meta.getRequestMetadata();
    const key = "visitor:groq:" + await digest(window + ":" + (ip ?? "unknown"));
    const visitor = await ctx.db.query("usage").withIndex("by_key", q => q.eq("key", key)).unique();
    if (visitor && visitor.count >= perVisitor) return false;

    // Two slots cover the image and text budget. Each slot's window starts at
    // the call itself so a burst cannot straddle two clock minutes.
    const slots = await ctx.db.query("usage").withIndex("by_key", q => q.eq("key", "rolling:groq")).take(2);
    if (slots.filter(slot => slot.window > now - minute).length >= perMinute) return false;

    // Check all allowances before writing. A denied call spends no slots.
    if (!await reserve(ctx, "daily:groq", daily, day)) return false;
    const free = slots.find(slot => slot.window <= now - minute);
    if (free) await ctx.db.patch(free._id, { window: now });
    else await ctx.db.insert("usage", { key: "rolling:groq", window: now, count: 1 });

    if (visitor) await ctx.db.patch(visitor._id, { count: visitor.count + 1 });
    else {
      const id = await ctx.db.insert("usage", { key, window, count: 1 });
      await ctx.scheduler.runAt((window + 1) * day, internal.usage.clearVisitor, { id });
    }
    return true;
  },
});
