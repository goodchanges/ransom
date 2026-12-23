import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { internal } from "../convex/_generated/api";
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
      expect(await viaAction(address)).toBe(true);
      vi.setSystemTime(now += 61_000);
    }
    expect(await viaAction(address)).toBe(false);
  }
  expect(await viaAction(5)).toBe(false);
});

it("only one visitor takes the last daily Groq slot, even across simultaneous requests", async () => {
  vi.stubEnv("GROQ_DAILY_LIMIT", "1");
  const { reserve, usage } = setup();
  const results = await Promise.all([reserve(), reserve("192.0.2.2")]);
  expect(results.sort()).toEqual([false, true]);
  const counters = await usage();
  vi.setSystemTime(midnight + 61_000);
  expect(await reserve("192.0.2.3")).toBe(false);
  expect(await usage()).toEqual(counters);
});

it("enforces two checks across a minute boundary and reopens each slot separately", async () => {
  const { reserve } = setup();
  vi.setSystemTime(midnight + 57_000);
  expect(await reserve()).toBe(true);
  vi.setSystemTime(midnight + 59_000);
  expect(await reserve()).toBe(true);
  vi.setSystemTime(midnight + 60_000);
  expect(await reserve("192.0.2.2")).toBe(false);
  vi.setSystemTime(midnight + 117_000);
  expect(await reserve()).toBe(true);
  expect(await reserve()).toBe(false);
  vi.setSystemTime(midnight + 119_000);
  expect(await reserve()).toBe(true);
});

it("denies a visitor before spending global slots and expires hashed visitor rows at midnight UTC", async () => {
  vi.stubEnv("GROQ_VISITOR_DAILY_LIMIT", "1");
  vi.setSystemTime(midnight - 90_000);
  const { t, reserve, usage } = setup();
  expect(await reserve()).toBe(true);
  const counters = await usage();
  expect(JSON.stringify(counters)).not.toContain("192.0.2.1");
  expect(await reserve()).toBe(false);
  expect(await usage()).toEqual(counters);
  expect(await reserve("192.0.2.2")).toBe(true);
  await vi.advanceTimersByTimeAsync(90_000);
  await t.finishInProgressScheduledFunctions();
  expect((await usage()).some(row => row.key.startsWith("visitor:"))).toBe(false);
  expect(await reserve()).toBe(true);
});

it("leaves capacity for another visitor when the configured day is smaller than the visitor budget", async () => {
  vi.stubEnv("GROQ_DAILY_LIMIT", "2");
  const { reserve } = setup();
  expect(await reserve()).toBe(true);
  expect(await reserve()).toBe(false);
  expect(await reserve("192.0.2.2")).toBe(true);
});

it("allows a lower minute limit and honors it across visitors", async () => {
  vi.stubEnv("GROQ_MINUTE_LIMIT", "1");
  const { reserve } = setup();
  expect(await reserve()).toBe(true);
  expect(await reserve("192.0.2.2")).toBe(false);
  vi.setSystemTime(midnight + 60_000);
  expect(await reserve("192.0.2.2")).toBe(true);
});

it.each([
  ...variables.map(key => [key, "0"] as const),
  ["GROQ_MINUTE_LIMIT", "3"],
  ["GROQ_DAILY_LIMIT", "100"],
  ["GROQ_DAILY_LIMIT", "-1"],
  ["GROQ_VISITOR_DAILY_LIMIT", "5.5"],
  ["GROQ_VISITOR_DAILY_LIMIT", "2checks"],
] as const)("fails closed with %s set to %s", async (key, value) => {
  vi.stubEnv(key, value);
  const { reserve, usage } = setup();
  expect(await reserve()).toBe(false);
  expect(await usage()).toEqual([]);
});
