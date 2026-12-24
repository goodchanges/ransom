import type { ProofReport } from "../convex/lib/observations";
import { SAMPLE_TAPE_SEED, tapeScene } from "../convex/lib/lines";

// All bundled toys are 1280 × 720 JPEGs.
export const sampleSize = { width: 1280, height: 720 } as const;

export const samples = [
  {
    id: "toy-1", name: "Robot", photo: "/samples/toy-1.jpg", seed: 1,
    mouth: { x: 0.5, y: 0.324, width: 0.065 }, frameWidth: 0.40,
  },
  {
    id: "toy-2", name: "Mr. Buttons", photo: "/samples/toy-2.jpg", seed: SAMPLE_TAPE_SEED,
    mouth: { x: 0.5, y: 0.385, width: 0.068 }, frameWidth: 0.60,
  },
  {
    id: "toy-3", name: "Soldier", photo: "/samples/toy-3.jpg", seed: 2,
    mouth: { x: 0.5, y: 0.284, width: 0.025 }, frameWidth: 0.255,
  },
] as const;

export function sampleScene(sample: typeof samples[number], tape: 1 | 2 | 3) {
  return tapeScene(sample.seed, tape);
}

export const deskChoices = [
  ["proof-messy", "desk.jpg", "Messy desk with a spoon"],
  ["proof-no-spoon", "desk final.jpg", "Clean desk without a spoon"],
  ["proof-clean", "desk final FINAL.jpg", "Clean desk with a spoon"],
] as const;

// These three photos can demonstrate one task. They cannot verify other chores.
export function supportsSampleProof(demo: boolean, { chore, proofObject }: { chore: string; proofObject: string }) {
  if (!demo || proofObject !== "spoon") return false;
  return /^(?:clean|clear|tidy)(?: up)? (?:(?:my|your|the|a) )?desk[.!?]*$/i.test(chore);
}

// Recorded from the bundled JPEGs via qwen/qwen3.8-27b on 2026-12-23 UTC.
// The task was "Clean your desk" with a spoon. Only story.ts decides the outcome.
export const sampleProofs = {
  "proof-messy": {
    "photo": "/samples/proof-messy.jpg",
    "report": {
      "choreDone": "no",
      "hasPerson": false,
      "hasPet": false,
      "hasPrivateDocument": false,
      "instructionsSeen": false,
      "note": "Messy desk with mugs, snacks, and a spoon.",
      "objectSeen": "yes"
    }
  },
  "proof-no-spoon": {
    "photo": "/samples/proof-no-spoon.jpg",
    "report": {
      "choreDone": "yes",
      "hasPerson": false,
      "hasPet": false,
      "hasPrivateDocument": false,
      "instructionsSeen": false,
      "note": "Tidy wooden desk with laptop, notebook, and mug.",
      "objectSeen": "no"
    }
  },
  "proof-clean": {
    "photo": "/samples/proof-clean.jpg",
    "report": {
      "choreDone": "yes",
      "hasPerson": false,
      "hasPet": false,
      "hasPrivateDocument": false,
      "instructionsSeen": false,
      "note": "A wooden desk holds a laptop, notebook, and cup.",
      "objectSeen": "yes"
    }
  }
} as const satisfies Record<string, { photo: string; report: ProofReport }>;

// Preserve the original observation in the case history. In the short
// verdict, let the Boss speak without reading the photo inventory first.
export function verdictLine(event: { text: string; recorded?: boolean }) {
  if (event.recorded) {
    for (const { report } of Object.values(sampleProofs)) {
      const observation = report.note + " ";
      if (event.text.startsWith(observation)) return event.text.slice(observation.length);
    }
  }
  return event.text;
}
