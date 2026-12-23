import { lostGlasses } from "../convex/lib/lines";
import type { FunctionReturnType } from "convex/server";
import type { api } from "../convex/_generated/api";

export type CaseData = NonNullable<FunctionReturnType<typeof api.cases.get>>;
export type CaseEvent = FunctionReturnType<typeof api.cases.events>[number];
export type TapeEvent = Extract<CaseEvent, { scene: unknown }>;
export type Credentials = FunctionReturnType<typeof api.cases.create>;

export const casePath = (view: string) => `/case/${view}`;
export const papersPath = (share: string) => `/papers/${share}`;
const ownerKey = (view: string) => `ransom.owner.${view}`;
const lastKey = "ransom.lastCase";

function stored(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

export function lastCase() {
  const view = stored(lastKey);
  return view && stored(ownerKey(view)) ? view : null;
}

export function credentials(viewToken: string) {
  const ownerToken = stored(ownerKey(viewToken));
  return ownerToken ? { viewToken, ownerToken } : null;
}

export function remember({ viewToken, ownerToken }: Credentials) {
  localStorage.setItem(ownerKey(viewToken), ownerToken);
  localStorage.setItem(lastKey, viewToken);
}

export function forget(view: string) {
  try {
    localStorage.removeItem(ownerKey(view));
    if (stored(lastKey) === view) localStorage.removeItem(lastKey);
  } catch { /* A read-only visitor may have blocked storage. */ }
}

export function messageFor(error: unknown, photoCheck = false) {
  const message = error instanceof Error ? error.message : "";
  if (message.includes("Too many requests")) return photoCheck ? lostGlasses : "That was a lot of requests. Try again next minute.";
  if (message.includes("invalid owner")) return "This case has ended or you no longer have the owner's key.";
  return "That didn’t go through. Check your connection and try again.";
}

export function timeLeft(deadline: number, now: number) {
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  const minutes = Math.floor(seconds / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (minutes >= 60 ? Math.floor(minutes / 60) + ":" : "") + pad(minutes % 60) + ":" + pad(seconds % 60);
}

export function isTape(event: CaseEvent): event is TapeEvent {
  return "scene" in event;
}

// Keep old replies in the chat history, out of both feedback panels while
// a different photo is waiting. Kevin may still speak during a check.
export function proofFeedback(events: CaseEvent[], pending: boolean, dismissed: number) {
  const messages = events.filter(e => !isTape(e));
  const last = messages.at(-1);
  const verdict = messages.filter(e => !["opening", "aside", "warning", "joined", "honourOffered"].includes(e.kind)).at(-1);
  const feedback = !pending && verdict && verdict.sequence > dismissed ? verdict : null;
  const latest = last === verdict && !feedback ? undefined : last;
  const rejected = !!feedback && feedback.kind !== "failed" && feedback.kind !== "refused";
  const heading = rejected ? "Try again" : feedback?.kind === "refused" ? "Photo refused" : "Check unavailable";
  return { latest, feedback, heading, rejected };
}

export function tapeNumber(event: TapeEvent) {
  return event.kind === "tape1" ? 1 : event.kind === "tape2" ? 2 : 3;
}

// On a fresh visit show the most recent recording. Once the visitor
// starts watching, deliver every subsequent arrival in order.
export function nextTape(tapes: TapeEvent[], seen: number, ended: boolean, reading: boolean) {
  if (!seen) return tapes.at(-1);
  if (!ended || reading) return;
  return tapes.find(tape => tape.sequence > seen);
}
