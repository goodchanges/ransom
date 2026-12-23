import type { Finding, ProofResult } from "./story";

type Flags = {
  hasPerson: boolean;
  hasPet: boolean;
  hasPrivateDocument: boolean;
  instructionsSeen: boolean;
};
export type Mouth = { x: number; y: number; width: number };
export type ToyReport = Flags & { isToyOrObject: boolean; suggestedName: string; mouth: Mouth; mouthFallback: boolean };
export type ProofReport = Flags & { choreDone: Finding; objectSeen: Finding; note: string };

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

const fallbackMouth = { x: 0.5, y: 0.55, width: 0.08 };

type Frame = { left: number; top: number; width: number; height: number; side: number };

function mouthOf(value: unknown, frame: Frame) {
  if (!record(value) || Object.keys(value).length !== 4) return null;
  const { left, top, right, bottom } = value;
  if (typeof left !== "number" || typeof top !== "number" ||
      typeof right !== "number" || typeof bottom !== "number") return null;

  // A missing mouth (all zeros) or unusable geometry needs a visible manual correction.
  const x = ((left + right) * frame.side / 2000 - frame.left) / frame.width;
  const y = ((top + bottom) * frame.side / 2000 - frame.top) / frame.height;
  const width = (right - left) * frame.side / 1000 / frame.width;
  if (x < width / 2 || x > 1 - width / 2 || top * frame.side < frame.top * 1000
      || bottom * frame.side > (frame.top + frame.height) * 1000
      || ![left, top, right, bottom].every(n => Number.isInteger(n) && n >= 0 && n <= 1000)
      || width < 0.01 || width > 0.4 || top >= bottom || y < 0.01 || y > 0.98) {
    return { mouth: fallbackMouth, mouthFallback: true };
  }
  return { mouth: { x, y, width }, mouthFallback: false };
}

function childName(value: string) {
  return value.trim().replace(/\s+/gu, " ").toLowerCase()
    .replace(/(^|[ -])\p{L}/gu, start => start.toUpperCase());
}

// These two JSON shapes have exactly seven keys, plus four for the mouth.
// Count key tokens as well, since JSON.parse silently overwrites duplicates.
export function parseReport(content: unknown, mode: "toy" | "proof", frame?: Frame): ToyReport | ProofReport | null {
  if (typeof content !== "string" || content.length > 2000) return null;
  const keys = content.match(/"(?:[^"\\]|\\.)*"\s*:/g);
  if (keys?.length !== (mode === "toy" ? 11 : 7)) return null;
  let data: unknown;
  try { data = JSON.parse(content); } catch { return null; }
  if (!record(data) || Object.keys(data).length !== 7) return null;
  const { hasPerson, hasPet, hasPrivateDocument, instructionsSeen } = data;
  if (typeof hasPerson !== "boolean" || typeof hasPet !== "boolean" ||
      typeof hasPrivateDocument !== "boolean" || typeof instructionsSeen !== "boolean") return null;
  const flags = { hasPerson, hasPet, hasPrivateDocument, instructionsSeen };
  if (mode === "toy") {
    const { isToyOrObject, suggestedName } = data;
    if (!frame) return null;
    const mouth = mouthOf(data.mouth, frame);
    if (typeof isToyOrObject !== "boolean" || !mouth || !shortText(suggestedName, 48)) return null;
    const name = childName(suggestedName);
    if (!shortText(name, 48)) return null;
    return { ...flags, isToyOrObject, suggestedName: name, ...mouth };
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
