import { expect, it } from "vitest";
import { tapeScene } from "../convex/lib/lines";
import { frameAt, speechCue, timeScene } from "../src/components/tapeTiming";

for (const seed of [0, 1, 2]) {
  for (const n of [1, 2, 3] as const) {
    it(`times the interruptions, stare and final hold in set ${seed}, tape ${n}`, () => {
      const scene = tapeScene(seed, n);
      const tape = timeScene(scene);
      expect(tape.duration).toBeGreaterThanOrEqual(5000);
      expect(tape.duration).toBeLessThanOrEqual(10000);
      const [first, middle, last] = tape.lines;
      expect(first!.start).toBe(250);
      expect(middle!.start - first!.end).toBe(250);
      expect(last!.start - middle!.end).toBeGreaterThanOrEqual(900);
      expect(tape.duration - last!.end).toBe(1000);

      for (const [i, line] of tape.lines.entries()) {
        expect(line.words.map(w => w.text).join(" ")).toBe(scene[i]!.text);
        expect(line.speaker).toBe(scene[i]!.speaker);
        const bump = frameAt(tape, line.start + 75).bump;
        expect(bump > 0).toBe(line.speaker === "Kevin");
        expect(frameAt(tape, line.start + 245).bump).toBe(0);
        for (const w of line.words) {
          const pose = frameAt(tape, w.start + (w.end - w.start) / (2 * w.beats));
          expect(pose.speaker).toBe(line.speaker);
          expect(pose.words[pose.active]).toBe(w);
          if (line.speaker === "Toy") expect(pose.open).toBeGreaterThan(0.6);
          else expect(pose.open).toBe(0);
          expect(frameAt(tape, w.end).open).toBe(0);
        }
        if (line.speaker !== "Toy") {
          for (let ms = line.start; ms < line.end; ms += 15) {
            if (frameAt(tape, ms).open !== 0) throw new Error(`Open mouth during ${line.speaker} at ${ms}`);
          }
        }
      }

      const stare = frameAt(tape, middle!.end);
      expect(stare).toMatchObject({ speaker: middle!.speaker, active: -1, open: 0, bump: 0 });
      expect(stare.words).toEqual(frameAt(tape, middle!.end - 1).words);
      expect(frameAt(tape, last!.start - 1)).toEqual(stare);
      expect(frameAt(tape, last!.start).active).toBe(0);
      expect(frameAt(tape, last!.start).cameraTime).toBe(stare.cameraTime);
      expect(frameAt(tape, last!.end)).toEqual(frameAt(tape, tape.duration - 1));
      expect(frameAt(tape, tape.duration)).toMatchObject({ ended: true, active: -1, open: 0 });
    });
  }
}

it("adds time to the stare alone when the exchange is short", () => {
  const tape = timeScene([
    { speaker: "Toy", text: "Oh." }, { speaker: "Kevin", text: "oh" }, { speaker: "Toy", text: "Oh." },
  ]);
  const [a, b, c] = tape.lines;
  expect(tape.duration).toBe(5000);
  expect(c!.start - b!.end).toBeGreaterThan(900);
  expect(a!.end - a!.start).toBe(c!.end - c!.start);
  expect(a!.end - a!.start).toBeLessThan(350);
});

it("closes on punctuation and caps an unusually long lab edit", () => {
  const tape = timeScene([{ speaker: "Toy", text: "Wait, please. It's you." }]);
  const [a, b, c] = tape.lines[0]!.words;
  expect(c!.start - b!.end).toBeGreaterThan(b!.start - a!.end);
  expect(frameAt(tape, (c!.start + b!.end) / 2)).toMatchObject({ open: 0, active: -1 });
  expect(frameAt(tape, 0)).toEqual(frameAt(tape, -1));
  expect(timeScene([{ speaker: "Toy", text: "wait ".repeat(60) }]).duration).toBe(10000);
});


it("uses real word boundaries without rewinding or advancing into the next speaker", () => {
  const tape = timeScene(tapeScene(0, 2));
  const [first, middle, last] = tape.lines;
  const word = first!.words[0]!;
  expect(speechCue(tape, 0, 0, word.start + 120)).toEqual({ start: word.start + 120, stopAt: word.end });
  expect(speechCue(tape, 0, 0, word.end)).toBeUndefined();
  expect(speechCue(tape, 1, 0, first!.end)).toEqual({ start: middle!.start, stopAt: last!.start - 1 });
  expect(frameAt(tape, speechCue(tape, 1, 0, first!.end)!.stopAt).speaker).toBe("Kevin");
  const final = last!.words.at(-1)!;
  expect(speechCue(tape, 2, final.offset, last!.start)?.stopAt).toBe(tape.duration - 1);
});

it("keeps the total at ten seconds even when three long lines need rounding", () => {
  const long = tapeScene(2, 3).map(line => ({ ...line, text: line.text.repeat(8) }));
  expect(timeScene(long).duration).toBe(10000);
});
