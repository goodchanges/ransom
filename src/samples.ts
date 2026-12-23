import { lineFor, SAMPLE_TAPE_SEED } from "../convex/lib/lines";

export const samples = [
  {
    name: "Robot", photo: "/samples/toy-1.jpg", seed: 4,
    mouth: { x: 0.5, y: 0.324, width: 0.065 }, frameWidth: 0.40,
  },
  {
    name: "Mr. Buttons", photo: "/samples/toy-2.jpg", seed: SAMPLE_TAPE_SEED,
    mouth: { x: 0.5, y: 0.385, width: 0.068 }, frameWidth: 0.60,
  },
  {
    name: "Soldier", photo: "/samples/toy-3.jpg", seed: 1,
    mouth: { x: 0.5, y: 0.284, width: 0.025 }, frameWidth: 0.255,
  },
] as const;

export function sampleScript(sample: typeof samples[number], tape: 1 | 2 | 3) {
  return lineFor(`tape${tape}`, {
    toyName: sample.name, chore: "Clean your desk", proofObject: "spoon",
  }, sample.seed).text;
}
