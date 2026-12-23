import { convexTest } from "convex-test";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "../convex/_generated/api";
import { loyaltyAt } from "../convex/lib/story";
import schema from "../convex/schema";
import { caseClock } from "../src/useCaseClock";

const startAt = Date.UTC(2026, 11, 24, 10);
const demo = { startAt, deadlineAt: startAt + 90_000 };

afterEach(() => { vi.useRealTimers(); });

it("returns a fresh Convex timestamp even without any database changes", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(startAt);
  const t = convexTest(schema, import.meta.glob("../convex/**/*.ts"));
  expect(await t.action(api.clock.now, {})).toBe(startAt);
  vi.advanceTimersByTime(5000);
  expect(await t.action(api.clock.now, {})).toBe(startAt + 5000);
});

it.each([-120_000, 120_000])("keeps countdown and loyalty on server time with %i ms wall clock skew", skew => {
  vi.useFakeTimers();
  vi.setSystemTime(startAt + skew);
  const sent = performance.now();
  vi.advanceTimersByTime(160);
  const read = caseClock(startAt + 80, sent, performance.now());
  expect(demo.deadlineAt - read(performance.now())).toBe(89_840);
  vi.advanceTimersByTime(44_840);
  expect(Date.now()).toBe(startAt + skew + 45_000);
  expect(demo.deadlineAt - read(performance.now())).toBe(45_000);
  expect(loyaltyAt(demo, read(performance.now()))).toBe(50);
  vi.setSystemTime(startAt - skew);
  vi.advanceTimersByTime(45_000);
  expect(read(performance.now())).toBe(demo.deadlineAt);
  expect(loyaltyAt(demo, read(performance.now()))).toBe(0);
});
