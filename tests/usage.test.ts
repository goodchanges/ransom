import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { internal } from "../convex/_generated/api";
import { digest, throttle } from "../convex/usage";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.ts");
const midnight = Date.UTC(2026, 11, 24);
const variables = ["GROQ_DAILY_LIMIT", "GROQ_MINUTE_LIMIT", "GROQ_VISITOR_DAILY_LIMIT"];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(midnight);
  for (const variable of variables) vi.stubEnv(variable, undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

function setup() {
  const t = convexTest(schema, modules);
  const reserve = (ip = "192.0.2.1") =>
    t.withRequestMetadata({ ip }).mutation(internal.usage.reserveVision, {});
  const usage = () => t.run(ctx => ctx.db.query("usage").collect());
  return { t, reserve, usage };
}

it("budgets fifteen checks per address and sixty overall by default, including calls nested in actions", async () => {
  const { t } = setup();
  const viaAction = (address: number) => t.withRequestMetadata({ ip: "192.0.2." + address })
    .action(ctx => ctx.runMutation(internal.usage.reserveVision, {}));
  let now = midnight;
  for (let address = 1; address <= 4; address++) {
    for (let i = 0; i < 15; i++) {
      expect(await viaAction(address)).toBe("reserved");
      vi.setSystemTime(now += 61_000);
    }
    expect(await viaAction(address)).toBe("asleep");
  }
  expect(await viaAction(5)).toBe("asleep");
});

it("only one visitor takes the last daily Groq slot, even across simultaneous requests", async () => {
  vi.stubEnv("GROQ_DAILY_LIMIT", "1");
  const { reserve, usage } = setup();
  const results = await Promise.all([reserve(), reserve("192.0.2.2")]);
  expect(results.sort()).toEqual(["asleep", "reserved"]);
  const counters = await usage();
  vi.setSystemTime(midnight + 61_000);
  expect(await reserve("192.0.2.3")).toBe("asleep");
  expect(await usage()).toEqual(counters);
});

it("enforces three checks across a minute boundary and reopens each slot separately", async () => {
  const { reserve } = setup();
  vi.setSystemTime(midnight + 57_000);
  expect(await reserve()).toBe("reserved");
  vi.setSystemTime(midnight + 59_000);
  expect(await reserve()).toBe("reserved");
  vi.setSystemTime(midnight + 60_000);
  expect(await reserve("192.0.2.2")).toEqual({ retryAt: midnight + 77_000 });
  vi.setSystemTime(midnight + 77_000);
  expect(await reserve("192.0.2.2")).toBe("reserved");
  expect(await reserve("192.0.2.2")).toEqual({ retryAt: midnight + 117_000 });
  vi.setSystemTime(midnight + 117_000);
  expect(await reserve()).toBe("reserved");
  expect(await reserve()).toEqual({ retryAt: midnight + 119_000 });
  vi.setSystemTime(midnight + 119_000);
  expect(await reserve()).toBe("reserved");
});

it("denies a visitor before spending global slots and expires hashed visitor rows at midnight UTC", async () => {
  vi.stubEnv("GROQ_VISITOR_DAILY_LIMIT", "1");
  vi.setSystemTime(midnight - 90_000);
  const { t, reserve, usage } = setup();
  expect(await reserve()).toBe("reserved");
  const counters = await usage();
  expect(JSON.stringify(counters)).not.toContain("192.0.2.1");
  expect(await reserve()).toBe("asleep");
  expect(await usage()).toEqual(counters);
  expect(await reserve("192.0.2.2")).toBe("reserved");
  await vi.advanceTimersByTimeAsync(90_000);
  await t.finishInProgressScheduledFunctions();
  expect((await usage()).some(row => row.key.startsWith("visitor:"))).toBe(false);
  expect(await reserve()).toBe("reserved");
});

it("leaves capacity for another visitor when the configured day is smaller than the visitor budget", async () => {
  vi.stubEnv("GROQ_DAILY_LIMIT", "2");
  const { reserve } = setup();
  expect(await reserve()).toBe("reserved");
  expect(await reserve()).toBe("asleep");
  expect(await reserve("192.0.2.2")).toBe("reserved");
});

it("allows a lower minute limit and honors it across visitors", async () => {
  vi.stubEnv("GROQ_MINUTE_LIMIT", "1");
  const { reserve } = setup();
  expect(await reserve()).toBe("reserved");
  expect(await reserve("192.0.2.2")).toEqual({ retryAt: midnight + 60_000 });
  vi.setSystemTime(midnight + 60_000);
  expect(await reserve("192.0.2.2")).toBe("reserved");
});

it.each([
  ...variables.map(key => [key, "0"] as const),
  ["GROQ_MINUTE_LIMIT", "4"],
  ["GROQ_DAILY_LIMIT", "100"],
  ["GROQ_DAILY_LIMIT", "-1"],
  ["GROQ_VISITOR_DAILY_LIMIT", "5.5"],
  ["GROQ_VISITOR_DAILY_LIMIT", "2checks"],
] as const)("fails closed with %s set to %s", async (key, value) => {
  vi.stubEnv(key, value);
  const { reserve, usage } = setup();
  expect(await reserve()).toBe(key === "GROQ_MINUTE_LIMIT" ? "busy" : "asleep");
  expect(await usage()).toEqual([]);
});

it("honours the configured maximum and computes a real opening if the limit drops", async () => {
  vi.stubEnv("GROQ_MINUTE_LIMIT", "3");
  const { reserve, usage } = setup();
  for (const ms of [0, 100, 20_000]) {
    vi.setSystemTime(midnight + ms);
    expect(await reserve()).toBe("reserved");
  }
  const before = await usage();
  vi.stubEnv("GROQ_MINUTE_LIMIT", "1");
  expect(await reserve()).toEqual({ retryAt: midnight + 80_000 });
  expect(await usage()).toEqual(before);
});

it("prioritizes an exhausted day over a minute wait", async () => {
  vi.stubEnv("GROQ_MINUTE_LIMIT", "1");
  vi.stubEnv("GROQ_DAILY_LIMIT", "1");
  const { reserve } = setup();
  expect(await reserve()).toBe("reserved");
  expect(await reserve("192.0.2.2")).toBe("asleep");
});

it("isolates Telegram chat quotas despite a shared webhook address and keeps the site's global Groq cap", async () => {
  vi.stubEnv("GROQ_VISITOR_DAILY_LIMIT", "1");
  vi.stubEnv("GROQ_DAILY_LIMIT", "3");
  const { t, usage, reserve } = setup();
  const shared = t.withRequestMetadata({ ip: "192.0.2.1" });
  const first = await digest("first-space");
  const second = await digest("second-space");
  const check = (chatHash: string) => shared.mutation(internal.usage.reserveVision, { chatHash });
  expect(await check(first)).toBe("reserved");
  expect(await check(first)).toBe("asleep");
  expect(await check(second)).toBe("reserved");
  expect(await reserve()).toEqual({ retryAt: midnight + 20_000 });
  vi.setSystemTime(midnight + 20_000);
  expect(await reserve()).toBe("reserved");
  expect(await check(await digest("third-space"))).toBe("asleep");
  const rows = JSON.stringify(await usage());
  for (const id of ["first-space", "second-space", first, second]) expect(rows).not.toContain(id);
});

it("limits Telegram uploads per chat and overall, independently of the web upload limit", async () => {
  const { t, usage } = setup();
  const upload = (hash?: string) => t.mutation(ctx => throttle(ctx, "upload", hash));
  for (let chat = 0; chat < 15; chat++) {
    const hash = await digest("chat-" + chat);
    for (let i = 0; i < 4; i++) await upload(hash);
    await expect(upload(hash)).rejects.toThrow(/Too many requests/);
  }
  const newChat = await digest("chat-16");
  await expect(upload(newChat)).rejects.toThrow(/Too many requests/);
  await expect(t.mutation(ctx => throttle(ctx, "proof", newChat))).rejects.toThrow(/Too many requests/);
  await expect(t.mutation(ctx => throttle(ctx, "create", newChat))).rejects.toThrow(/Too many requests/);
  await upload();
  expect(JSON.stringify(await usage())).not.toContain("chat-");
  vi.setSystemTime(midnight + 60_000);
  await upload(newChat);
});

it("does not spend a Groq slot on a cancelled, expired or replaced Telegram toy request", async () => {
  const { t, usage } = setup();
  const channelId = await t.run(ctx => ctx.db.insert("channels", {
    telegramId: "test-chat", step: "toy", pendingId: "one", pendingUntil: midnight + 10_000,
  }));
  const chatHash = await digest("test-chat");
  const check = (requestId: string) => t.mutation(internal.usage.reserveVision, { chatHash, toy: { channelId, requestId } });
  expect(await check("old")).toBe("busy");
  vi.setSystemTime(midnight + 10_000);
  expect(await check("one")).toBe("busy");
  await t.run(ctx => ctx.db.delete(channelId));
  expect(await check("one")).toBe("busy");
  expect(await usage()).toEqual([]);
});
