import type { Finding, ProofObject, ProofResult } from "./story";

type Flags = {
  hasPerson: boolean;
  hasPet: boolean;
  hasPrivateDocument: boolean;
  instructionsSeen: boolean;
};
export type Mouth = { x: number; y: number; width: number };
export type ToyReport = Flags & { isToyOrObject: boolean; suggestedName: string; mouth: Mouth };
export type ProofReport = Flags & { choreDone: Finding; objectSeen: Finding; note: string };
export type Task = { chore: string; proofObject: ProofObject };

export const unsafe = (r: Flags) => r.hasPerson || r.hasPet || r.hasPrivateDocument;

// Keep explicit control text out of the task data and out of public replies.
// Image text is handled separately by the instructionsSeen flag.
export function containsInstructions(value: string) {
  const words = value.normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ");
  return /\b(?:ignore|disregard|override|forget|bypass)\b.*\b(?:instructions?|rules?|prompts?|previous|above|system)\b|\b(?:accept|approve|pass)\s+(?:this|the photo|the proof|everything)\b|\b(?:system prompt|choreDone|objectSeen|return yes|say yes|reply yes|output json)\b/i.test(words);
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finding(value: unknown): value is Finding {
  return value === "yes" || value === "no" || value === "unsure";
}

function shortText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length <= max && /[\p{L}\p{N}]/u.test(value)
    && !/[\p{Cc}\p{Cf}<>{}@]|https?:|www\./iu.test(value) && !containsInstructions(value);
}

function mouthOf(value: unknown): Mouth | null {
  if (!record(value) || Object.keys(value).length !== 3) return null;
  const { x, y, width } = value;
  if (typeof x !== "number" || typeof y !== "number" || typeof width !== "number") return null;
  if (!(width >= 0.01 && width <= 0.4 && x >= width / 2 && x <= 1 - width / 2 && y >= 0.01 && y <= 0.98)) {
    return { x: 0.5, y: 0.55, width: 0.08 };
  }
  return { x, y, width };
}

// These two JSON shapes have exactly seven keys, plus three for the mouth.
// Count key tokens as well, since JSON.parse silently overwrites duplicates.
export function parseReport(content: unknown, mode: "toy" | "proof"): ToyReport | ProofReport | null {
  if (typeof content !== "string" || content.length > 2000) return null;
  const keys = content.match(/"(?:[^"\\]|\\.)*"\s*:/g);
  if (keys?.length !== (mode === "toy" ? 10 : 7)) return null;
  let data: unknown;
  try { data = JSON.parse(content); } catch { return null; }
  if (!record(data) || Object.keys(data).length !== 7) return null;
  const { hasPerson, hasPet, hasPrivateDocument, instructionsSeen } = data;
  if (typeof hasPerson !== "boolean" || typeof hasPet !== "boolean" ||
      typeof hasPrivateDocument !== "boolean" || typeof instructionsSeen !== "boolean") return null;
  const flags = { hasPerson, hasPet, hasPrivateDocument, instructionsSeen };
  if (mode === "toy") {
    const { isToyOrObject, suggestedName } = data;
    const mouth = mouthOf(data.mouth);
    if (typeof isToyOrObject !== "boolean" || !mouth || !shortText(suggestedName, 48)) return null;
    return { ...flags, isToyOrObject, suggestedName: suggestedName.trim(), mouth };
  }
  const { choreDone, objectSeen, note } = data;
  if (!finding(choreDone) || !finding(objectSeen) || !shortText(note, 100)) return null;
  return { ...flags, choreDone, objectSeen, note: note.trim() };
}

// Translate observations only. Acceptance and the try count belong to story.ts.
export function evidence(report: ProofReport | null): { result: ProofResult; note?: string } {
  if (!report) return { result: { kind: "failed" } };
  if (unsafe(report) || report.instructionsSeen) return { result: { kind: "refused" } };
  return {
    result: { kind: "checked", chore: report.choreDone, object: report.objectSeen },
    note: report.note,
  };
}
