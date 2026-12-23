import { lineFor, SAMPLE_TAPE_SEED } from "../convex/lib/lines";

// All bundled toys are 1280 × 720 JPEGs.
export const sampleSize = { width: 1280, height: 720 } as const;

export const samples = [
  {
    id: "toy-1", name: "Robot", photo: "/samples/toy-1.jpg", seed: 4,
    mouth: { x: 0.5, y: 0.324, width: 0.065 }, frameWidth: 0.40,
  },
  {
    id: "toy-2", name: "Mr. Buttons", photo: "/samples/toy-2.jpg", seed: SAMPLE_TAPE_SEED,
    mouth: { x: 0.5, y: 0.385, width: 0.068 }, frameWidth: 0.60,
  },
  {
    id: "toy-3", name: "Soldier", photo: "/samples/toy-3.jpg", seed: 1,
    mouth: { x: 0.5, y: 0.284, width: 0.025 }, frameWidth: 0.255,
  },
] as const;

export function sampleScript(sample: typeof samples[number], tape: 1 | 2 | 3) {
  return lineFor(`tape${tape}`, {
    toyName: sample.name, chore: "Clean your desk", proofObject: "spoon",
  }, sample.seed).text;
}

// These three photos can demonstrate one task. They cannot verify other chores.
export function supportsSampleProof(chore: string) {
  return /^(?:clean|clear|tidy)(?: up)? (?:(?:my|your|the|a) )?desk[.!?]*$/i.test(chore);
}

// Step 4 placeholders for the clean-desk demo only. No model has judged
// these images. Step 6 must replace these fixtures with recorded verdicts.
export const sampleProofs = {
  "proof-messy": {
    photo: "/samples/proof-messy.jpg",
    placeholder: { kind: "checked", chore: "no", object: "yes" },
  },
  "proof-no-spoon": {
    photo: "/samples/proof-no-spoon.jpg",
    placeholder: { kind: "checked", chore: "yes", object: "no" },
  },
  "proof-clean": {
    photo: "/samples/proof-clean.jpg",
    placeholder: { kind: "checked", chore: "yes", object: "yes" },
  },
} as const;
