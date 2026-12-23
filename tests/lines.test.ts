import { describe, expect, it } from "vitest";
import { lineFor, SAMPLE_TAPE_SEED, sceneText, tapeScene, type LineEvent } from "../convex/lib/lines";
import { proofObjects } from "../convex/lib/story";

const events: LineEvent[] = [
  "opening", "aside", "warning", "joined", "accepted", "wonBack",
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
    for (const event of events) {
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
});

describe("tape scenes", () => {
  const scripts = [
    [
      "Toy: I am being treated very badly.\nKevin: is the pillow ok\nToy: The pillow is lovely, Kevin. I'm filming.",
      "Toy: Please hurry. I have lost all hope.\nKevin: pancakes\nToy: Don't hurry.",
      "Boss: Say you want to go home.\nToy: I am home.\nBoss: That's not the line.",
    ],
    [
      "Toy: I am very scared. Pause. Look sad.\nBoss: Don't read that part.\nToy: Don't read that part.",
      "Toy: Do the chore, or we keep the toy.\nBoss: You are the toy.\nToy: We keep me.",
      "Toy: Final warning. We are very serious people.\nKevin: he wrote that himself\nBoss: He's better than me.",
    ],
    [
      "Toy: I will tell them nothing.\nKevin: biscuit?\nToy: My owner cries at adverts.",
      "Toy: Tonight, I escape.\nKevin: tonight is film night\nToy: Tomorrow, I escape.",
      "Toy: The door is open. The guard is asleep.\nBoss: So leave.\nToy: And wake Kevin?",
    ],
  ];

  it.each([0, 1, 2])("preserves the exact words and speaker order for set %i", seed => {
    for (const tape of [1, 2, 3] as const) {
      const scene = tapeScene(seed, tape);
      expect(scene).toHaveLength(3);
      expect(sceneText(scene)).toBe(scripts[seed]![tape - 1]);
      expect(tapeScene(seed + 3 * 127, tape)).toEqual(scene);
      for (const { speaker, text } of scene) {
        if (speaker === "Kevin") expect(text).toBe(text.toLowerCase());
      }
    }
  });

  it("selects the teddy set by default and rejects invalid seeds", () => {
    expect(SAMPLE_TAPE_SEED).toBe(0);
    expect(() => tapeScene(NaN, 2)).toThrow(RangeError);
    expect(() => tapeScene(1.1, 3)).toThrow(RangeError);
  });
});

it("leaves 001 and 002 for the kidnappers and puts the toy's coat on the hook", () => {
  const seeds = [0, 1, 2, 3, 4, 5];
  const cards = seeds.map(seed => lineFor("joined", details, seed).text).join(" ");
  expect(cards).toContain("Membership card number 003");
  expect(cards).not.toContain("Membership card number 001");
  const warnings = seeds.map(seed => lineFor("warning", details, seed).text).join(" ");
  expect(warnings).toContain("a little coat hook for");
  expect(warnings).not.toContain("a little hook for");
});
