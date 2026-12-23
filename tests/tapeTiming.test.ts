import { expect, it } from "vitest";
import { lineFor } from "../convex/lib/lines";
import { frameAt, timeScript } from "../src/components/tapeTiming";

it.each([0, 1, 2, 3, 4, 5])("keeps every word of tape set %i in order for 6–10 seconds", seed => {
  const details = { toyName: "Toy", chore: "Clean the desk", proofObject: "spoon" } as const;
  for (const event of ["tape1", "tape2", "tape3"] as const) {
    const script = lineFor(event, details, seed).text;
    const tape = timeScript(script);
    expect(tape.duration).toBeGreaterThanOrEqual(6000);
    expect(tape.duration).toBeLessThanOrEqual(10000);
    expect(tape.cues.flatMap(cue => cue.words.map(w => w.text)).join(" ")).toBe(script);
    for (const cue of tape.cues) {
      expect(cue.words.map(w => w.text).join(" ").length).toBeLessThanOrEqual(34);
      expect(frameAt(tape, cue.start).words).toBe(cue.words);
      for (const [i, w] of cue.words.entries()) {
        const pose = frameAt(tape, w.start + (w.end - w.start) / (2 * w.beats));
        expect(pose.active).toBe(i);
        expect(pose.open).toBeGreaterThan(0.6);
        expect(pose.open).toBeLessThanOrEqual(1);
        expect(frameAt(tape, w.end).open).toBe(0);
      }
    }
  }
});

it("closes on punctuation, holds the last caption and replays from the beginning", () => {
  const tape = timeScript("Wait, please.  It's you.");
  const [a, b, c] = tape.cues.flatMap(cue => cue.words);
  expect(c!.start - b!.end).toBeGreaterThan(b!.start - a!.end);
  expect(frameAt(tape, (c!.start + b!.end) / 2)).toMatchObject({ open: 0, active: -1 });
  const initial = frameAt(tape, 0);
  expect(initial.open).toBe(0);
  expect(frameAt(tape, -1)).toEqual(initial);
  expect(frameAt(tape, tape.duration)).toMatchObject({ open: 0, ended: true });
  expect(frameAt(tape, tape.duration + 100).words.map(w => w.text)).toEqual(["It's", "you."]);
  expect(frameAt(tape, 0)).toEqual(initial);
});

it("handles unfinished edits, one word and the duration cap", () => {
  expect(frameAt(timeScript("  "), 100)).toMatchObject({ open: 0, words: [] });
  expect(timeScript("Hello.").duration).toBe(6000);
  expect(timeScript("toast ".repeat(60)).duration).toBe(10000);
});

it("keeps a short punchline intact when the sentence needs two captions", () => {
  const tape = timeScript("Kevin's reading me the back of a cereal box.");
  expect(tape.cues.map(c => c.words.map(w => w.text).join(" "))).toEqual([
    "Kevin's reading me", "the back of a cereal box.",
  ]);
});
