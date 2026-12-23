import { describe, expect, it } from "vitest";
import { lineFor } from "../convex/lib/lines";
import { proofObjects, type StoryEvent } from "../convex/lib/story";

const events: StoryEvent[] = [
  "opening", "tape1", "tape2", "tape3", "warning", "joined", "accepted", "wonBack",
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
