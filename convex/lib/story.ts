export const proofObjects = ["spoon", "sock", "mug", "banana", "roll of tape", "playing card"] as const;
export type ProofObject = (typeof proofObjects)[number];
type Timing = { startAt: number; deadlineAt: number };
type CaseDetails = Timing & { toyName: string; toyPhoto: string; chore: string };
type Tape = 1 | 2 | 3;
type Release = "onTime" | "wonBack";
type PendingProof = { id: string; submittedAt: number };

type CaseState = CaseDetails & {
  proofObject: ProofObject;
  tries: number;
  lastTape: 0 | Tape;
  asideSent: boolean;
  warningSent: boolean;
};

type ActiveCase = CaseState & {
  status: "held" | "joined";
  pendingProof: PendingProof | null;
  release: null;
};

export type StoryCase = ActiveCase | (CaseState & {
  status: "freed";
  pendingProof: null;
  release: Release;
});

export type Finding = "yes" | "no" | "unsure";
export type ProofResult =
  | { kind: "checked"; chore: Finding; object: Finding }
  | { kind: "refused" }
  | { kind: "failed" };

// Row = chore, column = object. One photo produces one decision and at most one try.
const decisions = {
  yes: { yes: "accepted", no: "objectMissing", unsure: "objectUnclear" },
  no: { yes: "choreIncomplete", no: "bothMissing", unsure: "incompleteAndUnclearObject" },
  unsure: { yes: "choreUnclear", no: "unclearAndMissingObject", unsure: "bothUnclear" },
} as const satisfies Record<Finding, Record<Finding, string>>;

export type StoryEvent =
  | "opening" | `tape${Tape}` | "aside" | "warning" | "joined"
  | (typeof decisions)[Finding][Finding] | "wonBack" | "refused" | "failed"
  | "honourOffered" | "honourAccepted" | "honourWonBack";

export type StoryAction =
  | { type: "tape"; tape: Tape }
  | { type: "aside" | "warning" | "deadline" | "honour" }
  | { type: "submit" | "expireProof"; id: string }
  | { type: "judge"; id: string; result: ProofResult };

type Step = { state: StoryCase; events: StoryEvent[] };

// All times are in milliseconds. Supply one uniform draw in [0, 1).
export function createCase(details: CaseDetails, roll: number): Step {
  const { startAt, deadlineAt } = details;
  if (!Number.isFinite(startAt) || !Number.isFinite(deadlineAt) || deadlineAt <= startAt) {
    throw new RangeError("The deadline must be after the start.");
  }
  if (!(roll >= 0 && roll < 1)) throw new RangeError("Expected a draw in [0, 1).");
  const demo = deadlineAt - startAt === durationForCase(true);
  const proofObject = demo ? "spoon" : proofObjects[Math.floor(roll * proofObjects.length)]!;
  return {
    state: {
      ...details, proofObject, status: "held", tries: 0,
      lastTape: 0, asideSent: false, warningSent: false,
      pendingProof: null, release: null,
    },
    events: ["opening"],
  };
}

// The scheduler and the delivery guard must agree on the first valid whole millisecond.
function atPercent({ startAt, deadlineAt }: Timing, percent: number): number {
  return Math.ceil(startAt + (deadlineAt - startAt) * percent / 100);
}

export function tapeTimes(timing: Timing): [number, number, number] {
  return [atPercent(timing, 0), atPercent(timing, 50), atPercent(timing, 85)];
}

export function kevinTimes(timing: Timing) {
  return { aside: atPercent(timing, 25), warning: atPercent(timing, 70) };
}

export function proofExpiresAt(submittedAt: number): number {
  return submittedAt + 60_000;
}

export function loyaltyAt({ startAt, deadlineAt }: Timing, now: number): number {
  return Math.min(100, Math.max(0, 100 * (deadlineAt - now) / (deadlineAt - startAt)));
}

export function canReleaseOnHonour(state: StoryCase): boolean {
  return state.status !== "freed" && !state.pendingProof && state.tries >= 2;
}

// Expiry takes priority over both a verdict and the deadline, even if the job is late.
function expireCheck(state: ActiveCase, now: number, events: StoryEvent[]): ActiveCase {
  if (!state.pendingProof || now < proofExpiresAt(state.pendingProof.submittedAt)) return state;
  events.push("failed");
  return { ...state, pendingProof: null };
}

function checkDeadline(state: ActiveCase, now: number, events: StoryEvent[]): ActiveCase {
  if (state.status !== "held" || now < state.deadlineAt) return state;
  if (state.pendingProof && state.pendingProof.submittedAt < state.deadlineAt) return state;
  events.push("joined");
  return { ...state, status: "joined" };
}

function free(state: ActiveCase, when: number, method: "proof" | "honour", events: StoryEvent[]): Step {
  const onTime = when < state.deadlineAt;
  if (method === "proof") events.push(onTime ? "accepted" : "wonBack");
  else events.push(onTime ? "honourAccepted" : "honourWonBack");
  return {
    state: { ...state, status: "freed", pendingProof: null, release: onTime ? "onTime" : "wonBack" },
    events,
  };
}

export function applyAction(previous: StoryCase, action: StoryAction, now: number): Step {
  const events: StoryEvent[] = [];
  if (previous.status === "freed" || now < previous.startAt) return { state: previous, events };
  if (!Number.isFinite(now)) throw new RangeError("Expected a finite action time.");
  if (action.type === "expireProof" && action.id !== previous.pendingProof?.id) {
    return { state: previous, events };
  }
  let state = expireCheck(previous, now, events);
  state = checkDeadline(state, now, events);

  switch (action.type) {
    case "expireProof":
    case "deadline":
      break;
    case "aside":
    case "warning": {
      const sent = action.type === "aside" ? "asideSent" : "warningSent";
      const due = kevinTimes(state)[action.type];
      if (state.status === "held" && !state[sent] && now >= due && now < state.deadlineAt) {
        state = { ...state, [sent]: true };
        events.push(action.type);
      }
      break;
    }
    case "tape": {
      const due = tapeTimes(state)[action.tape - 1]!;
      if (state.status === "held" && now >= due && now < state.deadlineAt && action.tape > state.lastTape) {
        state = { ...state, lastTape: action.tape };
        events.push(`tape${action.tape}`);
      }
      break;
    }
    case "submit":
      // One check at a time. The caller supplies a unique ID per upload.
      if (!state.pendingProof) state = { ...state, pendingProof: { id: action.id, submittedAt: now } };
      break;
    case "judge": {
      const { pendingProof } = state;
      if (!pendingProof || pendingProof.id !== action.id || now < pendingProof.submittedAt) break;
      const { result } = action;
      state = { ...state, pendingProof: null };
      if (result.kind === "checked") {
        const decision = decisions[result.chore][result.object];
        if (decision === "accepted") {
          return free(state, pendingProof.submittedAt, "proof", events);
        }
        state = { ...state, tries: state.tries + 1 };
        events.push(decision);
        if (state.tries === 2) events.push("honourOffered");
      } else {
        events.push(result.kind);
      }
      // The deadline may have passed while this photo was being checked.
      state = checkDeadline(state, now, events);
      break;
    }
    case "honour":
      if (canReleaseOnHonour(state)) return free(state, now, "honour", events);
      break;
  }
  return { state, events };
}

// Both the scheduler and a demo skip walk the same ordered milestones.
export function storySchedule(state: Timing) {
  const [one, two, three] = tapeTimes(state);
  const { aside, warning } = kevinTimes(state);
  return [
    { at: one, action: { type: "tape", tape: 1 } },
    { at: aside, action: { type: "aside" } },
    { at: two, action: { type: "tape", tape: 2 } },
    { at: warning, action: { type: "warning" } },
    { at: three, action: { type: "tape", tape: 3 } },
    { at: state.deadlineAt, action: { type: "deadline" } },
  ] as const;
}

export function applyDue(state: StoryCase, now: number): Step {
  const events: StoryEvent[] = [];
  for (const { at, action } of storySchedule(state)) {
    if (at > now) break;
    const step = applyAction(state, action, now);
    events.push(...step.events);
    state = step.state;
  }
  return { state, events };
}

export function ignoreThem(state: StoryCase, demo: boolean, seenTape: Tape, now: number): Step {
  if (!demo || state.status !== "held" || state.lastTape !== seenTape || now < state.startAt ||
      (state.pendingProof && now < proofExpiresAt(state.pendingProof.submittedAt))) {
    return { state, events: [] };
  }
  // A delayed job may already be due. Catch up without extending the case.
  const target = seenTape === 3 ? state.deadlineAt : tapeTimes(state)[seenTape];
  const skip = Math.max(0, target - now);
  return applyDue({
    ...state, startAt: state.startAt - skip, deadlineAt: state.deadlineAt - skip,
  }, now);
}

// Demo duration is fixed. Real deadlines are relative to server time.
export function durationForCase(demo: boolean, durationMs?: number): number {
  if (demo && (durationMs === undefined || durationMs === 90_000)) return 90_000;
  if (!demo && durationMs !== undefined && Number.isSafeInteger(durationMs)
      && durationMs >= 15 * 60_000 && durationMs <= 7 * 86_400_000) return durationMs;
  throw new RangeError("Use 90 seconds for a demo or 15 minutes to 7 days for a real case.");
}
