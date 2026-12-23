import { describe, expect, it } from "vitest";
import {
  applyAction, canReleaseOnHonour, ignoreThem, createCase, loyaltyAt, tapeTimes, kevinTimes, proofExpiresAt,
  type Finding, type ProofResult, type StoryAction, type StoryCase,
} from "../convex/lib/story";

const startAt = 1_800_000_000_000;
const deadlineAt = startAt + 90_000;
const details = {
  toyName: "Mr. Buttons",
  toyPhoto: "toy-photo-id",
  chore: "Clean your desk",
  startAt,
  deadlineAt,
};
const fresh = () => createCase(details, 0).state;
const submit = (state: StoryCase, now = startAt, id = "photo-1") =>
  applyAction(state, { type: "submit", id }, now);
const judge = (state: StoryCase, result: ProofResult, now = startAt, id = "photo-1") =>
  applyAction(state, { type: "judge", id, result }, now);
const checked = (chore: Finding, object: Finding): ProofResult => ({ kind: "checked", chore, object });
const accepted = checked("yes", "yes");
const missing = checked("yes", "no");
const deadline = { type: "deadline" } as const;
const honour = { type: "honour" } as const;

describe("case setup and timing in milliseconds", () => {
  it("starts held with an opening note, no attempts and no stored loyalty", () => {
    const { state, events } = createCase(details, 0.4);
    expect(state).toMatchObject({
      ...details, status: "held", proofObject: "spoon", tries: 0, pendingProof: null, release: null,
    });
    expect(state).not.toHaveProperty("loyalty");
    expect(events).toEqual(["opening"]);
  });

  it("uses all six intervals for real deadlines and always a spoon for a 90-second try", () => {
    const real = { ...details, deadlineAt: startAt + 3_600_000 };
    const objects = ["spoon", "sock", "mug", "banana", "roll of tape", "playing card"];
    for (const [i, object] of objects.entries()) {
      for (const roll of [i / 6, (i + 0.9999) / 6]) {
        expect(createCase(real, roll).state.proofObject).toBe(object);
        expect(createCase(details, roll).state.proofObject).toBe("spoon");
      }
    }
  });

  it("rejects invalid time windows or random inputs", () => {
    for (const end of [startAt, startAt - 1, Infinity, NaN]) {
      expect(() => createCase({ ...details, deadlineAt: end }, 0)).toThrow(RangeError);
    }
    for (const roll of [-0.1, 1, NaN]) expect(() => createCase(details, roll)).toThrow(RangeError);
  });

  it("times tapes for a 90-second case and a six-hour case", () => {
    expect(tapeTimes(fresh())).toEqual([startAt, startAt + 45_000, startAt + 76_500]);
    const hour = 3_600_000;
    const long = createCase({ ...details, deadlineAt: startAt + 6 * hour }, 0).state;
    expect(tapeTimes(long)).toEqual([startAt, startAt + 3 * hour, startAt + 5 * hour + 360_000]);
  });

  it.each([
    [-1, 100], [0, 100], [11_250, 87.5], [45_000, 50], [76_500, 15], [90_000, 0], [90_001, 0],
  ])("derives loyalty at offset %i", (offset, expected) => {
    expect(loyaltyAt(fresh(), startAt + offset)).toBeCloseTo(expected);
  });

  it("fires each tape once, never early, and permits warnings while held", () => {
    let state = fresh();
    for (const tape of [1, 2, 3] as const) {
      const due = tapeTimes(state)[tape - 1]!;
      const action = { type: "tape", tape } as const;
      expect(applyAction(state, action, due - 1).events).toEqual([]);
      const step = applyAction(state, action, due);
      expect(step.events).toEqual([`tape${tape}`]);
      state = step.state;
      expect(applyAction(state, action, due).events).toEqual([]);
    }
    expect(applyAction(state, { type: "warning" }, deadlineAt - 1).events).toEqual(["warning"]);
  });

  it("joins once at the deadline and suppresses further tapes and warnings", () => {
    const state = fresh();
    expect(applyAction(state, deadline, deadlineAt - 1)).toEqual({ state, events: [] });
    const joined = applyAction(state, deadline, deadlineAt);
    expect(joined.state.status).toBe("joined");
    expect(joined.events).toEqual(["joined"]);
    for (const action of [deadline, { type: "tape", tape: 3 }, { type: "warning" }] as const) {
      expect(applyAction(joined.state, action, deadlineAt + 1).events).toEqual([]);
    }
  });
});

describe("whole-millisecond schedules", () => {
  it.each([90_001, 90_003, 90_007, 21_600_013])("never schedules or drops a fractional tape for %i ms", duration => {
    let state = createCase({ ...details, deadlineAt: startAt + duration }, 0).state;
    const due = tapeTimes(state);
    expect(due).toEqual([startAt, startAt + Math.ceil(duration / 2), startAt + Math.ceil(duration * 17 / 20)]);
    for (const tape of [1, 2, 3] as const) {
      const when = due[tape - 1]!;
      const action = { type: "tape", tape } as const;
      expect(applyAction(state, action, when - 1).events).toEqual([]);
      const step = applyAction(state, action, when);
      expect(step.events).toEqual([`tape${tape}`]);
      state = step.state;
      expect(applyAction(state, action, when + 1)).toEqual({ state, events: [] });
    }
  });

  it("schedules Kevin at 25% and 70%, rounded up only when needed", () => {
    expect(kevinTimes(fresh())).toEqual({ aside: startAt + 22_500, warning: startAt + 63_000 });
    expect(kevinTimes({ startAt, deadlineAt: deadlineAt + 1 })).toEqual({
      aside: startAt + 22_501, warning: startAt + 63_001,
    });
    expect(kevinTimes({ startAt, deadlineAt: startAt + 21_600_000 })).toEqual({
      aside: startAt + 5_400_000, warning: startAt + 15_120_000,
    });
  });

  it.each(["aside", "warning"] as const)("delivers Kevin's %s once while held, even if the job is late", type => {
    const state = createCase({ ...details, deadlineAt: deadlineAt + 1 }, 0).state;
    const due = startAt + (type === "aside" ? 22_501 : 63_001);
    expect(applyAction(state, { type }, due - 1)).toEqual({ state, events: [] });
    for (const now of [due, due + 10]) {
      const step = applyAction(state, { type }, now);
      expect(step.events).toEqual([type]);
      expect(applyAction(step.state, { type }, now + 1)).toEqual({ state: step.state, events: [] });
    }
    const waiting = submit(state, deadlineAt).state;
    expect(applyAction(waiting, { type }, state.deadlineAt)).toEqual({ state: waiting, events: [] });
    expect(applyAction(waiting, { type }, state.deadlineAt + 1).events).toEqual([]);
    const joined = applyAction(state, { type }, state.deadlineAt);
    expect(joined.events).toEqual(["joined"]);
    expect(applyAction(joined.state, { type }, state.deadlineAt + 1).events).toEqual([]);
  });

  it("tracks the two Kevin jobs independently", () => {
    let state = fresh();
    for (const type of ["aside", "warning"] as const) {
      const step = applyAction(state, { type }, kevinTimes(state)[type]);
      expect(step.events).toEqual([type]);
      state = step.state;
    }
    for (const type of ["aside", "warning"] as const) {
      expect(applyAction(state, { type }, deadlineAt - 1)).toEqual({ state, events: [] });
    }
  });
});

describe("proof timing", () => {
  it("frees on time when both checks pass before the deadline", () => {
    const step = judge(submit(fresh()).state, accepted, startAt + 100);
    expect(step.state).toMatchObject({ status: "freed", release: "onTime", tries: 0, pendingProof: null });
    expect(step.events).toEqual(["accepted"]);
  });

  it("lets a joined toy be won back", () => {
    const joined = applyAction(fresh(), deadline, deadlineAt).state;
    const step = judge(submit(joined, deadlineAt + 1).state, accepted, deadlineAt + 2);
    expect(step.state).toMatchObject({ status: "freed", release: "wonBack" });
    expect(step.events).toEqual(["wonBack"]);
  });

  it("treats a submission exactly at the deadline as late even if the job is delayed", () => {
    const late = submit(fresh(), deadlineAt);
    expect(late.events).toEqual(["joined"]);
    expect(late.state.status).toBe("joined");
    expect(judge(late.state, accepted, deadlineAt + 1).state.release).toBe("wonBack");
  });

  it("waits silently for a timely submission and honours its time even after the deadline", () => {
    const pending = submit(fresh(), deadlineAt - 1).state;
    for (const action of [deadline, { type: "warning" }, { type: "tape", tape: 3 }] as const) {
      expect(applyAction(pending, action, deadlineAt)).toEqual({ state: pending, events: [] });
    }
    const step = judge(pending, accepted, deadlineAt + 1_000);
    expect(step.state).toMatchObject({ status: "freed", release: "onTime" });
    expect(step.events).toEqual(["accepted"]);
  });

  it.each([
    [missing, 1, "objectMissing"],
    [checked("unsure", "yes"), 1, "choreUnclear"],
    [{ kind: "refused" }, 0, "refused"],
    [{ kind: "failed" }, 0, "failed"],
  ] as const)("joins immediately after a timely check ends unsuccessfully (%j)", (result, tries, event) => {
    const pending = submit(fresh(), deadlineAt - 1).state;
    const waiting = applyAction(pending, deadline, deadlineAt).state;
    const step = judge(waiting, result, deadlineAt + 5);
    expect(step.state).toMatchObject({ status: "joined", tries, pendingProof: null, release: null });
    expect(step.events).toEqual([event, "joined"]);
  });

  it("keeps the original pending photo and ignores stale or repeated results", () => {
    const original = Object.freeze(fresh());
    const pending = submit(original).state;
    expect(original.pendingProof).toBeNull();
    expect(submit(pending, startAt + 1, "photo-2")).toEqual({ state: pending, events: [] });
    expect(judge(pending, accepted, startAt + 2, "photo-2")).toEqual({ state: pending, events: [] });
    const rejected = judge(pending, missing, startAt + 3).state;
    expect(judge(rejected, missing, startAt + 4)).toEqual({ state: rejected, events: [] });
    const next = submit(rejected, startAt + 5, "photo-2").state;
    expect(judge(next, accepted, startAt + 6)).toEqual({ state: next, events: [] });
  });
});

describe("photo check expiry", () => {
  const expire = { type: "expireProof", id: "photo-1" } as const;
  const sent = deadlineAt - 10_000;
  const expiry = sent + 60_000;

  it("exports an absolute expiry and honours the last valid millisecond", () => {
    const pending = submit(fresh(), sent).state;
    expect(proofExpiresAt(sent)).toBe(expiry);
    expect(applyAction(pending, expire, expiry - 1)).toEqual({ state: pending, events: [] });
    expect(judge(pending, accepted, expiry - 1).state.release).toBe("onTime");
  });

  it("expires at 60 seconds exactly, then applies a deferred deadline just once", () => {
    const waiting = applyAction(submit(fresh(), sent).state, deadline, deadlineAt).state;
    const step = applyAction(waiting, expire, expiry);
    expect(step.events).toEqual(["failed", "joined"]);
    expect(step.state).toMatchObject({ pendingProof: null, tries: 0, status: "joined" });
    expect(applyAction(step.state, expire, expiry + 1)).toEqual({ state: step.state, events: [] });
    expect(judge(step.state, accepted, expiry + 2)).toEqual({ state: step.state, events: [] });
  });

  it.each([accepted, missing, { kind: "refused" } as const])("ignores %j at expiry even before the timeout job runs", result => {
    const step = judge(submit(fresh(), sent).state, result, expiry);
    expect(step.events).toEqual(["failed", "joined"]);
    expect(step.state).toMatchObject({ pendingProof: null, tries: 0, release: null, status: "joined" });
  });

  it("still applies the deadline if the timeout job was lost", () => {
    const step = applyAction(submit(fresh()).state, deadline, deadlineAt);
    expect(step.events).toEqual(["failed", "joined"]);
    expect(step.state.status).toBe("joined");
  });

  it("allows a new photo at expiry and ignores old verdicts and jobs", () => {
    const expired = submit(fresh()).state;
    const retry = submit(expired, startAt + 60_000, "new");
    expect(retry.events).toEqual(["failed"]);
    expect(retry.state).toMatchObject({ status: "held", tries: 0, pendingProof: { id: "new" } });
    const state = retry.state;
    expect(judge(state, missing, startAt + 60_001)).toEqual({ state, events: [] });
    expect(applyAction(state, expire, startAt + 60_002)).toEqual({ state, events: [] });
    expect(judge(state, accepted, startAt + 60_003, "new").state.release).toBe("onTime");
  });

  it("removes a stuck check even when the case already joined", () => {
    const pending = submit(fresh(), deadlineAt).state;
    const step = applyAction(pending, expire, deadlineAt + 60_000);
    expect(step.events).toEqual(["failed"]);
    expect(step.state).toMatchObject({ status: "joined", pendingProof: null, tries: 0 });
  });

  it("unblocks honour release without waiting for the timeout job", () => {
    const first = judge(submit(fresh()).state, missing).state;
    const second = judge(submit(first, startAt, "b").state, missing, startAt, "b").state;
    const pending = submit(second, sent, "c").state;
    expect(applyAction(pending, honour, expiry - 1).events).toEqual([]);
    const step = applyAction(pending, honour, expiry);
    expect(step.events).toEqual(["failed", "joined", "honourWonBack"]);
    expect(step.state).toMatchObject({ tries: 2, status: "freed", release: "wonBack", pendingProof: null });
  });
});

describe("tries and honour release", () => {
  it.each([
    ["no", "yes", "choreIncomplete"],
    ["yes", "no", "objectMissing"],
    ["no", "no", "bothMissing"],
    ["unsure", "yes", "choreUnclear"],
    ["yes", "unsure", "objectUnclear"],
    ["unsure", "unsure", "bothUnclear"],
    ["no", "unsure", "incompleteAndUnclearObject"],
    ["unsure", "no", "unclearAndMissingObject"],
  ] as const)("chore %s and object %s give one try and a specific reason", (chore, object, reason) => {
    const step = judge(submit(fresh()).state, checked(chore, object));
    expect(step.state).toMatchObject({ status: "held", tries: 1, pendingProof: null });
    expect(step.events).toEqual([reason]);
    expect(canReleaseOnHonour(step.state)).toBe(false);
  });

  it("lets an in-flight third proof decide before an honour release can override it", () => {
    const first = judge(submit(fresh()).state, missing).state;
    const second = judge(submit(first, startAt, "b").state, missing, startAt, "b").state;
    const pending = submit(second, deadlineAt - 1, "c").state;
    expect(canReleaseOnHonour(pending)).toBe(false);
    expect(applyAction(pending, honour, deadlineAt)).toEqual({ state: pending, events: [] });
    const timely = judge(pending, accepted, deadlineAt + 1, "c");
    expect(timely.state.release).toBe("onTime");
    const rejected = judge(pending, missing, deadlineAt + 1, "c");
    expect(rejected.state.status).toBe("joined");
    expect(canReleaseOnHonour(rejected.state)).toBe(true);
    expect(applyAction(rejected.state, honour, deadlineAt + 2).state.release).toBe("wonBack");
  });

  it("offers exactly at the second counted try, excluding refusals and failures", () => {
    let state = fresh();
    expect(canReleaseOnHonour(state)).toBe(false);
    const outcomes: ProofResult[] = [missing, { kind: "refused" }, { kind: "failed" }];
    for (const [i, result] of outcomes.entries()) {
      const id = String(i);
      const step = judge(submit(state, startAt, id).state, result, startAt, id);
      state = step.state;
      expect(state).toMatchObject({ tries: 1, pendingProof: null, status: "held" });
      expect(step.events).toEqual([["objectMissing", "refused", "failed"][i]]);
      expect(applyAction(state, honour, startAt)).toEqual({ state, events: [] });
    }
    const second = judge(submit(state, startAt, "4").state, checked("unsure", "yes"), startAt, "4");
    expect(second.state.tries).toBe(2);
    expect(second.events).toEqual(["choreUnclear", "honourOffered"]);
    expect(canReleaseOnHonour(second.state)).toBe(true);
    const third = judge(submit(second.state, startAt, "5").state, missing, startAt, "5");
    expect(third.events).toEqual(["objectMissing"]);
    expect(canReleaseOnHonour(third.state)).toBe(true);
    const released = applyAction(second.state, honour, deadlineAt - 1);
    expect(released.state).toMatchObject({ status: "freed", release: "onTime" });
    expect(released.events).toEqual(["honourAccepted"]);
    expect(canReleaseOnHonour(released.state)).toBe(false);
    const joined = applyAction(second.state, deadline, deadlineAt).state;
    const won = applyAction(joined, honour, deadlineAt + 1);
    expect(won.state).toMatchObject({ status: "freed", release: "wonBack" });
    expect(won.events).toEqual(["honourWonBack"]);
  });
});

it("freed is final for every action, including future tapes, warnings and deadlines", () => {
  const freed = Object.freeze(judge(submit(fresh()).state, accepted).state);
  const actions: StoryAction[] = [
    { type: "tape", tape: 1 }, { type: "tape", tape: 2 }, { type: "tape", tape: 3 },
    { type: "aside" }, { type: "warning" }, { type: "expireProof", id: "photo-1" }, deadline, honour, { type: "submit", id: "new" },
    { type: "judge", id: "photo-1", result: missing },
  ];
  for (const now of [startAt, startAt + 80_000, deadlineAt, deadlineAt + 1]) {
    for (const action of actions) {
      const step = applyAction(freed, action, now);
      expect(step.state).toBe(freed);
      expect(step.events).toEqual([]);
    }
  }
});

describe("Ignore them", () => {
  const first = () => applyAction(fresh(), { type: "tape", tape: 1 }, startAt).state;
  const skip = (state: StoryCase, seen: 1 | 2 | 3, offset: number) =>
    ignoreThem(state, true, seen, startAt + offset);

  it("moves the window, including loyalty, without changing duration or mutating its input", () => {
    const original = first();
    const second = skip(original, 1, 8_000);
    expect(original).toMatchObject({ startAt, deadlineAt, lastTape: 1 });
    expect(second.events).toEqual(["aside", "tape2"]);
    expect(second.state).toMatchObject({ startAt: startAt - 37_000, deadlineAt: deadlineAt - 37_000 });
    expect(loyaltyAt(second.state, startAt + 8000)).toBe(50);
    const third = skip(second.state, 2, 15_000);
    expect(third.events).toEqual(["warning", "tape3"]);
    expect(tapeTimes(third.state)[2]).toBe(startAt + 15_000);
    expect(loyaltyAt(third.state, startAt + 15_000)).toBe(15);
    const joined = skip(third.state, 3, 21_000);
    expect(joined.events).toEqual(["joined"]);
    expect(joined.state.status).toBe("joined");
    expect(joined.state.deadlineAt).toBe(startAt + 21_000);
    expect(joined.state.deadlineAt - joined.state.startAt).toBe(90_000);
    expect(loyaltyAt(joined.state, joined.state.deadlineAt)).toBe(0);
    expect(skip(joined.state, 3, 22_000)).toEqual({ state: joined.state, events: [] });
  });

  it.each([0, 22_499, 22_500, 44_999, 45_000, 45_001])("skips at %i ms without repeating an aside or moving time forward", offset => {
    const before = applyAction(first(), { type: "aside" }, startAt + offset);
    const after = skip(before.state, 1, offset);
    expect([...before.events, ...after.events]).toEqual(["aside", "tape2"]);
    expect(after.state.deadlineAt).toBe(Math.min(deadlineAt, startAt + offset + 45_000));
    expect(skip(after.state, 1, offset)).toEqual({ state: after.state, events: [] });
  });

  it.each([45_000, 62_999, 63_000, 76_499, 76_500])("skips from the second tape at %i ms", offset => {
    const second = skip(first(), 1, 45_000);
    const before = applyAction(second.state, { type: "warning" }, startAt + offset);
    const after = skip(before.state, 2, offset);
    expect([...before.events, ...after.events]).toEqual(["warning", "tape3"]);
    expect(after.state.deadlineAt).toBe(startAt + offset + 13_500);
    expect(skip(after.state, 2, offset).events).toEqual([]);
  });

  it("catches up delayed deliveries in story order and respects the real deadline", () => {
    expect(skip(first(), 1, 78_000).events).toEqual(["aside", "tape2", "warning", "tape3"]);
    expect(skip(first(), 1, 90_000).events).toEqual(["joined"]);
  });

  it("ignores early or mismatched requests, non-demos, in-flight checks and freed toys", () => {
    const held = first();
    const checking = submit(held, startAt).state;
    const freed = judge(checking, accepted, startAt + 1).state;
    for (const state of [fresh(), checking, freed]) {
      expect(skip(state, 1, 500)).toEqual({ state, events: [] });
    }
    expect(skip(held, 1, -1)).toEqual({ state: held, events: [] });
    expect(skip(held, 2, 500)).toEqual({ state: held, events: [] });
    expect(ignoreThem(held, false, 1, startAt + 500)).toEqual({ state: held, events: [] });
  });
});
