import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, type MutationCtx } from "./_generated/server";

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
    throw new Error("Too many requests. Try again next minute.");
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
