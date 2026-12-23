import { describe, expect, it } from "vitest";
import { lineFor, SAMPLE_TAPE_SEED } from "../convex/lib/lines";
import { proofObjects, type StoryEvent } from "../convex/lib/story";

const events: StoryEvent[] = [
  "opening", "tape1", "tape2", "tape3", "aside", "warning", "joined", "accepted", "wonBack",
  "choreIncomplete", "objectMissing", "bothMissing", "choreUnclear", "objectUnclear",
  "bothUnclear", "incompleteAndUnclearObject", "unclearAndMissingObject",
  "refused", "failed", "honourOffered", "honourAccepted", "honourWonBack",
];
const details = { toyName: "Mr. Buttons", chore: "Clean your desk", proofObject: "spoon" } as const;

describe("seeded lines", () => {
  it.each(events)("%s has six distinct repeatable variants", (event) => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 6; seed++) {
      const line = lineFor(event, details, seed);
      expect(line).toEqual(lineFor(event, details, seed));
      expect(line.text).not.toMatch(/undefined|\$\{|!|\p{Extended_Pictographic}/u);
      if (line.speaker === "Kevin") expect(line.text).toBe(line.text.toLowerCase());
      if (event.startsWith("tape")) expect(line.speaker).toBe("Toy");
      seen.add(line.text);
    }
    expect(seen.size).toBe(6);
  });

  it("announces the game, toy, chore and object in every opening", () => {
    for (const proofObject of proofObjects) {
      for (let seed = 0; seed < 6; seed++) {
        const input = { toyName: "Pip & Dot", chore: "fold the towels.", proofObject };
        const { text, speaker } = lineFor("opening", input, seed);
        expect(speaker).toBe("Boss");
        expect(text).toMatch(/^This is a game\./);
        expect(text).toContain(input.toyName);
        expect(text).toContain("Fold the towels.");
        expect(text).toContain(`a ${proofObject}`);
        expect(text).not.toContain("..");
      }
    }
  });

  it("handles trailing punctuation and keeps multiword names intact", () => {
    const input = { ...details, toyName: "Captain Button Jr.", chore: "  put the books away!  " };
    const { text } = lineFor("opening", input, 0);
    expect(text).toContain("We have Captain Button Jr. Put the books away. Show a spoon");
  });

  it("keeps proof instructions specific even when the object takes several words", () => {
    for (const event of ["objectMissing", "objectUnclear", "bothMissing", "bothUnclear",
      "incompleteAndUnclearObject", "unclearAndMissingObject"] as const) {
      for (let seed = 0; seed < 6; seed++) {
        const input = { ...details, proofObject: "roll of tape" } as const;
        expect(lineFor(event, input, seed).text).toContain(input.proofObject);
      }
    }
  });

  it("mentions the membership card and the way back in every joining note", () => {
    for (let seed = 0; seed < 6; seed++) {
      const { text } = lineFor("joined", details, seed);
      expect(text).toContain(details.toyName);
      expect(text).toMatch(/membership card/i);
      expect(text).toMatch(/win .*back/i);
    }
  });
});

describe("the Boss's instructions", () => {
  it.each([
    ["clean my desk", "Clean your desk."],
    ["do my laundry", "Do your laundry."],
    ["I need to call my mum", "Call your mum."],
    ["walk the dog", "The job: walk the dog."],
    ["pay the electricity bill", "The job: pay the electricity bill."],
    ["reply to Sam", "The job: reply to Sam."],
    ["the dishes", "The job: the dishes."],
    ["finish my essay by tonight", "Finish your essay by tonight."],
    ["  I have\n to  clean\t my   desk...  ", "Clean your desk."],
    ["I should make myself a sandwich", "Make yourself a sandwich."],
    ["I should sort my mystery novels", "Sort your mystery novels."],
  ])("rewrites “%s” in every variant that includes the chore", (chore, expected) => {
    const slots = {
      opening: [0, 1, 2, 3, 4, 5],
      choreIncomplete: [0, 4],
      bothMissing: [0, 3],
    } as const;
    for (const event of ["opening", "choreIncomplete", "bothMissing"] as const) {
      for (const seed of slots[event]) {
        const { text } = lineFor(event, { ...details, chore }, seed);
        expect(text).toContain(expected);
        expect(text).not.toMatch(/[\r\n\t]| {2}|\.\./);
      }
    }
  });
});

describe("repeatable dialogue", () => {
  it("rotates repeated non-tape events, including non-counting checks", () => {
    for (const event of events.filter(event => !event.startsWith("tape"))) {
      const readings = new Set<string>();
      for (let occurrence = 0; occurrence < 6; occurrence++) {
        const line = lineFor(event, details, 42, occurrence);
        expect(lineFor(event, details, 42, occurrence)).toEqual(line);
        readings.add(line.text);
      }
      expect(readings.size).toBe(6);
    }
  });

  it("uses the case try count by default for repeated rejections", () => {
    const one = { ...details, tries: 1 };
    const two = { ...details, tries: 2 };
    expect(lineFor("objectMissing", one, 5)).not.toEqual(lineFor("objectMissing", two, 5));
  });

  it("gives Kevin all six asides and warnings", () => {
    for (const event of ["aside", "warning"] as const) {
      for (let seed = 0; seed < 6; seed++) {
        const line = lineFor(event, details, seed);
        expect(line.speaker).toBe("Kevin");
        expect(line.text).toBe(line.text.toLowerCase());
      }
    }
  });

  it.each([0, 1, 2, 3, 4, 5])("keeps seed %i connected across retries with 15–25 words in 2–3 sentences", seed => {
    for (const event of ["tape1", "tape2", "tape3"] as const) {
      const line = lineFor(event, details, seed);
      expect(lineFor(event, { ...details, tries: 2 }, seed, 3)).toEqual(line);
      const words = line.text.split(/\s+/).length;
      const sentences = line.text.match(/[.?](?=\s|$)/g)?.length ?? 0;
      expect(words).toBeGreaterThanOrEqual(15);
      expect(words).toBeLessThanOrEqual(25);
      expect(sentences).toBeGreaterThanOrEqual(2);
      expect(sentences).toBeLessThanOrEqual(3);
    }
  });

  it("exports the chore-neutral sample arc", () => {
    expect(lineFor("tape1", details, SAMPLE_TAPE_SEED).text).toContain("Just do the chore");
    expect(lineFor("tape2", details, SAMPLE_TAPE_SEED).text).toContain("The food is actually very good here.");
    expect(lineFor("tape3", details, SAMPLE_TAPE_SEED).text).toContain("Kevin tucks me in. When did you last tuck me in?");
  });
});
