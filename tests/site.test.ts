import { readFileSync } from "node:fs";
import { validatePhoto } from "../convex/lib/photo";
import { afterEach, expect, it, vi } from "vitest";
import { sampleProofs, verdictLine } from "../src/samples";
import { lostGlasses, tapeScene } from "../convex/lib/lines";
import { casePath, credentials, forget, lastCase, messageFor, nextTape, papersPath, proofFeedback, remember, tapeNumber, timeLeft,
  type TapeEvent } from "../src/site";

it("provides the same public 1200×630 preview to both crawlers before JavaScript runs", () => {
  const html = readFileSync("index.html", "utf8");
  const tags = new Map(Array.from(html.matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]+)"/g),
    ([, key, value]) => [key, value] as const));
  expect(tags.get("twitter:card")).toBe("summary_large_image");
  for (const field of ["title", "description", "image", "image:alt"]) {
    expect(tags.get("og:" + field)).toBeTruthy();
    expect(tags.get("twitter:" + field)).toBe(tags.get("og:" + field));
  }
  const image = new URL(tags.get("og:image")!);
  expect(image.origin).toBe("https://mild-civet-131.convex.site");
  const { width, height } = validatePhoto(new Uint8Array(readFileSync("public" + image.pathname)).buffer);
  expect([width, height]).toEqual([1200, 630]);
  expect([tags.get("og:image:width"), tags.get("og:image:height")]).toEqual([String(width), String(height)]);
});

it("keeps recorded observations in history while the short verdict delivers the line", () => {
  for (const { report } of Object.values(sampleProofs)) {
    const text = report.note + " The spoon checks out.";
    const event = { text, recorded: true };
    expect(verdictLine(event)).toBe("The spoon checks out.");
    expect(event.text).toBe(text);
    expect(verdictLine({ text, recorded: false })).toBe(text);
  }
  expect(verdictLine({ text: "I see a spoon.", recorded: true })).toBe("I see a spoon.");
});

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

it("keeps previous rejections out of both panels during a new check", () => {
  const previous = { sequence: 1, at: 1, kind: "objectMissing", text: "Missing spoon.", speaker: "Boss", recorded: true } as const;
  expect(proofFeedback([previous], false, 0)).toMatchObject({
    latest: previous, feedback: previous, heading: "Try again", rejected: true,
  });
  expect(proofFeedback([previous], true, 0)).toMatchObject({ latest: undefined, feedback: null });
  expect(proofFeedback([previous], false, 1)).toMatchObject({ latest: undefined, feedback: null });
  const aside = { sequence: 2, at: 2, kind: "aside", text: "pancakes", speaker: "Kevin", recorded: false } as const;
  expect(proofFeedback([previous, aside], true, 0)).toMatchObject({ latest: aside, feedback: null });
});

it.each([["failed", "Check unavailable"], ["refused", "Photo refused"]] as const)(
  "presents %s without a rejection heading or style", (kind, heading) => {
    const message = { sequence: 1, at: 1, kind, text: "No try used.", speaker: "Boss", recorded: false } as const;
    expect(proofFeedback([message], false, 0)).toEqual({ latest: message, feedback: message, heading, rejected: false });
  },
);

it("offers another minute for a throttled photo check", () => {
  const error = new Error("Too many requests. Try again next minute.");
  expect(messageFor(error, true)).toBe(lostGlasses);
  expect(messageFor(error)).toBe("That was a lot of requests. Try again next minute.");
});
