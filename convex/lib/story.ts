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
  | "opening" | `tape${Tape}` | "warning" | "joined"
  | (typeof decisions)[Finding][Finding] | "wonBack" | "refused" | "failed"
  | "honourOffered" | "honourAccepted" | "honourWonBack";

export type StoryAction =
  | { type: "tape"; tape: Tape }
  | { type: "warning" | "deadline" | "honour" }
  | { type: "submit"; id: string }
  | { type: "judge"; id: string; result: ProofResult };

type Step = { state: StoryCase; events: StoryEvent[] };

// All times are in milliseconds. Supply one uniform draw in [0, 1).
export function createCase({ sample, ...details }: CaseDetails & { sample?: boolean }, roll: number): Step {
  const { startAt, deadlineAt } = details;
  if (!Number.isFinite(startAt) || !Number.isFinite(deadlineAt) || deadlineAt <= startAt) {
    throw new RangeError("The deadline must be after the start.");
  }
  if (!(roll >= 0 && roll < 1)) throw new RangeError("Expected a draw in [0, 1).");
  const proofObject = sample ? "spoon" : proofObjects[Math.floor(roll * proofObjects.length)]!;
  return {
    state: {
      ...details, proofObject, status: "held", tries: 0,
      lastTape: 0, pendingProof: null, release: null,
    },
    events: ["opening"],
  };
}

export function tapeTimes({ startAt, deadlineAt }: Timing): [number, number, number] {
  const duration = deadlineAt - startAt;
  return [startAt, startAt + duration / 2, startAt + duration * 0.85];
}

export function loyaltyAt({ startAt, deadlineAt }: Timing, now: number): number {
  return Math.min(100, Math.max(0, 100 * (deadlineAt - now) / (deadlineAt - startAt)));
}

export function canReleaseOnHonour(state: StoryCase): boolean {
  return state.status !== "freed" && !state.pendingProof && state.tries >= 2;
}

// Every action observes expiry, even if the deadline job itself is late.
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
  let state = checkDeadline(previous, now, events);

  switch (action.type) {
    case "deadline":
      break;
    case "warning":
      if (state.status === "held" && now < state.deadlineAt) events.push("warning");
      break;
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
