import { afterEach, expect, it, vi } from "vitest";
import { tapeScene } from "../convex/lib/lines";
import { casePath, credentials, forget, lastCase, nextTape, papersPath, remember, tapeNumber, timeLeft,
  type TapeEvent } from "../src/site";

const tapes: TapeEvent[] = ([1, 2, 3] as const).map(number => ({
  sequence: number * 2, at: number * 1000, kind: `tape${number}`, scene: [...tapeScene(0, number)],
}));

it("waits for a first tape and starts at the latest on a fresh visit", () => {
  expect(nextTape([], 0, false, false)).toBeUndefined();
  expect(nextTape(tapes, 0, false, false)).toBe(tapes[2]);
  expect(tapes.map(tapeNumber)).toEqual([1, 2, 3]);
});

it("holds new arrivals until the current tape ends and the visitor finishes reading", () => {
  const seen = tapes[0]!.sequence;
  expect(nextTape(tapes, seen, false, false)).toBeUndefined();
  expect(nextTape(tapes, seen, true, true)).toBeUndefined();
  expect(nextTape(tapes, seen, false, true)).toBeUndefined();
  expect(nextTape(tapes, seen, true, false)).toBe(tapes[1]);
  expect(nextTape(tapes, tapes[1]!.sequence, true, false)).toBe(tapes[2]);
  expect(nextTape(tapes, tapes[2]!.sequence, true, false)).toBeUndefined();
});

it("counts down to zero on the final millisecond and never shows a negative time", () => {
  expect(timeLeft(91000, 1000)).toBe("01:30");
  expect(timeLeft(91000, 90999)).toBe("00:01");
  expect(timeLeft(91000, 91000)).toBe("00:00");
  expect(timeLeft(91000, 94000)).toBe("00:00");
  expect(timeLeft(3661000, 0)).toBe("1:01:01");
});

afterEach(() => { vi.unstubAllGlobals(); });

it("keeps control of each case in its own browser storage entry, outside both links", () => {
  const entries = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    setItem: (k: string, v: string) => entries.set(k, v),
    getItem: (k: string) => entries.get(k) ?? null,
    removeItem: (k: string) => entries.delete(k),
  });
  const first = { viewToken: "reader", ownerToken: "owner" };
  const second = { viewToken: "another", ownerToken: "different" };
  remember(first);
  remember(second);
  expect(casePath(first.viewToken)).toBe("/case/reader");
  expect(papersPath("paper")).toBe("/papers/paper");
  expect(credentials(first.viewToken)).toEqual(first);
  expect(credentials("paper")).toBeNull();
  forget(first.viewToken);
  expect(credentials(first.viewToken)).toBeNull();
  expect(lastCase()).toBe(second.viewToken);
  expect(credentials(second.viewToken)).toEqual(second);
  forget(second.viewToken);
  expect(lastCase()).toBeNull();
});
