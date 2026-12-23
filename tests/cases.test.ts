import { readFileSync } from "node:fs";
import { convexTest } from "convex-test";
import { afterEach, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { kevinTimes, proofExpiresAt, tapeTimes } from "../convex/lib/story";
import { day } from "../convex/usage";
import { tapeScene } from "../convex/lib/lines";
import { sampleScene, samples } from "../src/samples";

const modules = import.meta.glob("../convex/**/*.ts");
const cases = api.cases;
const sample = {
  toy: { sample: "toy-2" }, toyName: "Buttons", chore: "clean my desk", demo: true,
} as const;
const jpeg = (name: string) => new Uint8Array(readFileSync(`public/samples/${name}.jpg`)).buffer;
const proof = jpeg("proof-clean");
const uploaded = { jpeg: jpeg("toy-2"), mouth: samples[1].mouth };
const accepted = { kind: "checked", chore: "yes", object: "yes" } as const;

function setup() {
  vi.useFakeTimers();
  vi.setSystemTime(Date.UTC(2026, 11, 24, 10));
  return convexTest(schema, modules);
}
afterEach(() => { vi.useRealTimers(); });

async function start(toy: { sample: typeof samples[number]["id"] } | typeof uploaded = sample.toy, demo = true) {
  const t = setup();
  const checked = "sample" in toy ? toy : {
    ticket: await t.mutation(internal.cases.stageToy, { jpeg: toy.jpeg }), mouth: toy.mouth,
  };
  const owner = await t.mutation(cases.create, { ...sample, toy: checked, demo, durationMs: demo ? 90_000 : 900_000 });
  const view = { viewToken: owner.viewToken };
  const read = () => t.query(cases.get, view);
  const history = () => t.query(cases.events, view);
  const kinds = async () => (await history()).map(e => e.kind);
  const row = (await t.run(ctx => ctx.db.query("cases").unique()))!;
  const caseId = row._id;
  const advance = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
    await t.finishInProgressScheduledFunctions();
  };
  const submit = (photo: "proof-clean" | "proof-messy" | "proof-no-spoon") =>
    t.mutation(cases.submitProof, { ...owner, sample: photo });
  const pending = () => t.mutation(internal.cases.startProof, { ...owner, jpeg: proof }).then(r => r.checkId);
  const judge = (checkId: string, result: typeof accepted | { kind: "refused" | "failed" } = accepted) =>
    t.mutation(internal.cases.applyVerdict, { caseId, checkId, result });
  return { t, owner, view, read, history, kinds, row, caseId, advance, submit, pending, judge };
}

it("runs a sample to an on-time release, with no further story jobs after it", async () => {
  const { t, read, history, kinds, advance, submit } = await start();
  expect(await read()).toMatchObject({
    toyPhoto: samples[1].photo, mouth: samples[1].mouth, frameWidth: samples[1].frameWidth,
    photoWidth: 1280, photoHeight: 720, lineSeed: samples[1].seed, proofObject: "spoon",
  });
  await advance(1);
  expect(await kinds()).toEqual(["opening", "tape1"]);
  expect((await history())[1]).toMatchObject({ scene: sampleScene(samples[1], 1) });
  await submit("proof-clean");
  await advance(1);
  expect(await read()).toMatchObject({ status: "freed", release: "onTime", proofExpiresAt: null, missedTapes: [2, 3] });
  await advance(120_000);
  expect(await kinds()).toEqual(["opening", "tape1", "accepted"]);
  await expect(submit("proof-messy")).rejects.toThrow();
  expect(await t.run(ctx => ctx.db.query("tapes").unique())).toMatchObject({ number: 1 });
});

it.each([
  { id: "toy-1", seed: 1 }, { id: "toy-2", seed: 0 }, { id: "toy-3", seed: 2 },
] as const)("gives $id its own three scenes", async ({ id, seed }) => {
  const { read, history, advance } = await start({ sample: id });
  await advance(90_000);
  expect((await read())?.lineSeed).toBe(seed);
  const events = await history();
  expect(events[0]).toMatchObject({ kind: "opening", speaker: "Boss", text: expect.any(String) });
  for (const number of [1, 2, 3] as const) {
    const event = events.find(e => e.kind === `tape${number}`);
    expect(event).toMatchObject({ scene: tapeScene(seed, number) });
    expect(event).not.toHaveProperty("text");
    expect(event).not.toHaveProperty("speaker");
  }
});

it("keeps one set across all three tapes for an uploaded toy", async () => {
  const { row, history, advance } = await start(uploaded);
  await advance(90_000);
  const scenes = (await history()).flatMap(event => "scene" in event ? [event.scene] : []);
  expect(scenes).toEqual(([1, 2, 3] as const).map(number => tapeScene(row.lineSeed % 3, number)));
});

it("delivers each job once at its due time, joins and can be won back", async () => {
  const { t, caseId, read, row, advance, kinds, submit } = await start();
  const [first, second, third] = tapeTimes(row.story);
  const { aside, warning } = kevinTimes(row.story);
  const expected = ["opening"];
  for (const [due, kind] of [
    [first, "tape1"], [aside, "aside"], [second, "tape2"], [warning, "warning"],
    [third, "tape3"], [row.story.deadlineAt, "joined"],
  ] as const) {
    if (due > first) {
      await advance(due - Date.now() - 1);
      expect(await kinds()).toEqual(expected);
    }
    await advance(1);
    expected.push(kind);
    expect(await kinds()).toEqual(expected);
  }
  expect((await read())?.status).toBe("joined");
  await t.mutation(internal.schedule.tick, { caseId, action: { type: "deadline" } });
  await submit("proof-clean");
  await advance(1);
  expect(await read()).toMatchObject({ status: "freed", release: "wonBack", missedTapes: [] });
  expect(await kinds()).toEqual([...expected, "wonBack"]);
});

it("ignores an early, repeated or superseded job", async () => {
  const { t, caseId, advance, kinds } = await start();
  const warning = () => t.mutation(internal.schedule.tick, { caseId, action: { type: "warning" } });
  await warning();
  await advance(45_001);
  await t.mutation(internal.schedule.tick, { caseId, action: { type: "tape", tape: 1 } });
  await advance(18_000);
  await warning();
  await warning();
  expect(await kinds()).toEqual(["opening", "tape1", "aside", "tape2", "warning"]);
});

it("uses submission time when the verdict arrives after the deadline", async () => {
  const { advance, pending, read, judge, kinds } = await start();
  await advance(89_000);
  const id = await pending();
  await advance(2_000);
  expect((await read())?.status).toBe("held");
  await judge(id);
  await judge(id);
  expect(await read()).toMatchObject({ status: "freed", release: "onTime" });
  expect((await kinds()).slice(-2)).toEqual(["tape3", "accepted"]);
});

it("expires a lost photo check at 60 seconds without spending a try or accepting a stale result", async () => {
  const { advance, pending, read, judge, kinds } = await start();
  await advance(80_000);
  const lost = await pending();
  const expiry = (await read())!.proofExpiresAt!;
  expect(expiry).toBe(proofExpiresAt(Date.now()));
  await expect(pending()).rejects.toThrow();
  await advance(expiry - Date.now() - 1);
  expect(await read()).toMatchObject({ status: "held", proofExpiresAt: expiry });
  await advance(1);
  expect(await read()).toMatchObject({ status: "joined", tries: 0, proofExpiresAt: null });
  const newId = await pending();
  await judge(lost);
  expect((await read())?.status).toBe("joined");
  await judge(newId);
  expect((await kinds()).slice(-3)).toEqual(["failed", "joined", "wonBack"]);
});

it("offers honour only after two actual rejections", async () => {
  const { t, owner, submit, read, advance, kinds } = await start();
  await submit("proof-messy");
  await advance(1);
  await t.mutation(cases.honour, owner);
  expect(await read()).toMatchObject({ tries: 1, status: "held", canReleaseOnHonour: false });
  await submit("proof-no-spoon");
  await advance(1);
  expect(await read()).toMatchObject({ tries: 2, canReleaseOnHonour: true });
  await t.mutation(cases.honour, owner);
  expect((await kinds()).slice(-4)).toEqual(["choreIncomplete", "objectMissing", "honourOffered", "honourAccepted"]);
});

it("cancels pending jobs and erases an ended case, including an in-flight photo", async () => {
  const { t, caseId, owner, read, kinds, row, pending, judge, advance } = await start(uploaded);
  expect(row).not.toHaveProperty("frameWidth");
  expect(await read()).toMatchObject({ mouth: uploaded.mouth, photoWidth: 1280, photoHeight: 720 });
  expect(await read()).not.toHaveProperty("frameWidth");
  const id = await pending();
  const scheduled = await t.run(async ctx => {
    await ctx.db.insert("channels", { caseId, telegramId: "private" });
    const current = (await ctx.db.get(caseId))!;
    const proof = (await ctx.db.query("proofPhotos").unique())!;
    return [...current.jobs, ...current.checkJobs, proof.job];
  });
  await t.mutation(cases.end, owner);
  await t.run(async ctx => {
    for (const job of scheduled) expect((await ctx.db.system.get("_scheduled_functions", job))?.state.kind).toBe("canceled");
    for (const table of ["cases", "channels", "events", "proofPhotos", "tapes"] as const) {
      expect(await ctx.db.query(table).first()).toBeNull();
    }
    expect(await ctx.db.system.query("_storage").first()).toBeNull();
  });
  await judge(id);
  await advance(day + 1);
  expect(await read()).toBeNull();
  expect(await kinds()).toEqual([]);
});

it("removes refused photos immediately, other proofs at 24 hours, and keeps a real toy", async () => {
  const { t, read, pending, judge, advance, submit } = await start(uploaded, false);
  await expect(submit("proof-clean")).rejects.toThrow();
  const refused = await pending();
  await judge(refused, { kind: "refused" });
  expect(await t.run(ctx => ctx.db.query("proofPhotos").first())).toBeNull();
  const id = await pending();
  await judge(id, { kind: "failed" });
  expect((await read())?.tries).toBe(0);
  expect(await t.run(ctx => ctx.db.query("proofPhotos").first())).toBeNull();
  await judge(await pending());
  const photo = (await t.run(ctx => ctx.db.query("proofPhotos").unique()))!;
  await t.mutation(internal.schedule.deleteProof, { caseId: photo.caseId, checkId: photo.checkId });
  await advance(photo.deleteAt - Date.now() - 1);
  expect(await t.run(ctx => ctx.db.system.get("_storage", photo.file))).toBeTruthy();
  await advance(1);
  expect(await t.run(ctx => ctx.db.system.get("_storage", photo.file))).toBeNull();
  expect(await t.run(ctx => ctx.db.query("proofPhotos").first())).toBeNull();
  expect((await read())?.toyPhoto).toBeTruthy();
});

it("deletes a demo, its events and both kinds of files at 24 hours", async () => {
  const { t, read, row, advance, pending, kinds } = await start(uploaded);
  await t.mutation(internal.schedule.deleteDemo, { caseId: row._id });
  await advance(30_000);
  await pending();
  await advance(row.story.startAt + day - Date.now() - 1);
  expect((await read())?.status).toBe("joined");
  await advance(1);
  expect(await read()).toBeNull();
  expect(await kinds()).toEqual([]);
  await t.run(async ctx => {
    expect(await ctx.db.system.query("_storage").first()).toBeNull();
    expect(await ctx.db.query("tapes").first()).toBeNull();
    expect(await ctx.db.query("proofPhotos").first()).toBeNull();
  });
});

it("reserves the last daily slot exactly once and resets at midnight UTC", async () => {
  const t = setup();
  const reserve = () => t.mutation(internal.usage.reserveDaily, { service: "test", limit: 2 });
  expect(await reserve()).toBe(true);
  expect((await Promise.all([reserve(), reserve()])).sort()).toEqual([false, true]);
  expect(await reserve()).toBe(false);
  vi.setSystemTime(Date.UTC(2026, 11, 25));
  expect(await reserve()).toBe(true);
  await expect(t.mutation(internal.usage.reserveDaily, { service: "test", limit: NaN })).rejects.toThrow();
});

it("replays all three desk reports for an uploaded toy in a 90-second try", async () => {
  const { read, history, submit, advance } = await start(uploaded);
  expect(await read()).toMatchObject({ demo: true, proofObject: "spoon" });
  for (const photo of ["proof-messy", "proof-no-spoon", "proof-clean"] as const) {
    await submit(photo);
    await advance(1);
  }
  expect((await history()).filter(e => e.recorded).map(e => e.kind)).toEqual([
    "choreIncomplete", "objectMissing", "accepted",
  ]);
  expect(await read()).toMatchObject({ tries: 2, status: "freed" });
});

it.each(["uploaded", "bundled"])("blocks recorded reports for a real %s case even with a spoon", async source => {
  const { t, row, submit, read } = await start(source === "uploaded" ? uploaded : sample.toy, false);
  await t.run(ctx => ctx.db.patch(row._id, { story: { ...row.story, proofObject: "spoon" } }));
  await expect(submit("proof-clean")).rejects.toThrow(/90-second/);
  expect(await read()).toMatchObject({ tries: 0, proofExpiresAt: null });
});

it("blocks desk reports for an older uploaded demo requiring another object", async () => {
  const { t, row, submit } = await start(uploaded);
  await t.run(ctx => ctx.db.patch(row._id, { story: { ...row.story, proofObject: "mug" } }));
  await expect(submit("proof-clean")).rejects.toThrow(/spoon/);
});

it("does not accept a sample desk fixture as evidence for a different chore", async () => {
  const t = setup();
  const owner = await t.mutation(cases.create, { ...sample, chore: "do my laundry" });
  await expect(t.mutation(cases.submitProof, { ...owner, sample: "proof-clean" })).rejects.toThrow();
  await vi.advanceTimersByTimeAsync(1);
  await t.finishInProgressScheduledFunctions();
  expect(await t.query(cases.get, { viewToken: owner.viewToken })).toMatchObject({
    status: "held", tries: 0, proofExpiresAt: null,
  });
});

it("rejects client-supplied verdicts and overlapping submissions", async () => {
  const { t, owner, submit, advance, read } = await start();
  const forged = { ...owner, sample: "proof-messy" as const, result: accepted };
  await expect(t.mutation(cases.submitProof, forged)).rejects.toThrow();
  await submit("proof-messy");
  await expect(submit("proof-clean")).rejects.toThrow();
  await advance(1);
  expect(await read()).toMatchObject({ status: "held", tries: 1 });
});

it("paginates a long event history and drains it after access is revoked", async () => {
  const { t, view, owner, caseId, advance } = await start();
  await advance(1);
  await t.run(async ctx => {
    const initial = (await ctx.db.query("events").first())!;
    if (!("text" in initial)) throw new Error("Expected the opening note first.");
    for (let sequence = 3; sequence <= 105; sequence++) {
      await ctx.db.insert("events", {
        caseId, sequence, at: initial.at, kind: initial.kind, speaker: initial.speaker, text: initial.text,
      });
    }
    await ctx.db.patch(caseId, { eventCount: 105 });
  });
  const latest = await t.query(cases.events, view);
  expect(latest).toHaveLength(100);
  expect(latest[0]?.sequence).toBe(6);
  const older = await t.query(cases.events, { ...view, before: latest[0]!.sequence });
  expect(older.map(e => e.sequence)).toEqual([1, 2, 3, 4, 5]);
  await t.mutation(cases.end, owner);
  expect(await t.query(cases.events, view)).toEqual([]);
  await advance(1);
  expect(await t.run(ctx => ctx.db.query("events").first())).toBeNull();
});

const demoEvents = ["opening", "tape1", "aside", "tape2", "warning", "tape3", "joined"];

it.each([
  { elapsed: 8_000, seenTape: 1, target: 45_000, count: 4 },
  { elapsed: 22_500, seenTape: 1, target: 45_000, count: 4 },
  { elapsed: 50_000, seenTape: 2, target: 76_500, count: 6 },
  { elapsed: 63_000, seenTape: 2, target: 76_500, count: 6 },
  { elapsed: 83_000, seenTape: 3, target: 90_000, count: 7 },
] as const)("skips from $elapsed ms, then runs the remaining jobs on the shifted clock", async ({
  elapsed, seenTape, target, count,
}) => {
  const { t, owner, advance, kinds, read, history } = await start();
  await advance(elapsed);
  const before = await history();
  await t.mutation(cases.ignoreThem, { ...owner, seenTape });
  const after = await history();
  // convex-test rounds successive commits within one fake millisecond up
  // to the next transaction millisecond. The event records that exact time.
  const now = after.at(-1)!.at;
  expect(await read()).toMatchObject({
    startAt: now - target, deadlineAt: now + 90_000 - target, status: seenTape === 3 ? "joined" : "held",
  });
  expect(await kinds()).toEqual(demoEvents.slice(0, count));
  expect(after.slice(0, before.length)).toEqual(before);
  for (const event of after.slice(before.length)) expect(event.at).toBe(now);
  if (seenTape === 1) {
    await advance(now + 17_999 - Date.now());
    expect(await kinds()).toEqual(demoEvents.slice(0, 4));
    await advance(1);
    expect(await kinds()).toEqual(demoEvents.slice(0, 5));
    await advance(13_500);
    expect(await kinds()).toEqual(demoEvents.slice(0, 6));
  }
  if (seenTape < 3) {
    await advance(now + 90_000 - target - Date.now() - 1);
    expect((await read())?.status).toBe("held");
    await advance(1);
  }
  expect((await read())?.status).toBe("joined");
  await advance(90_000);
  expect(await kinds()).toEqual(demoEvents);
});

it("accepts only the latest delivered tape, even with two simultaneous clicks and old jobs", async () => {
  const { t, owner, caseId, advance, read, kinds, history, row, submit } = await start();
  const skip = (seenTape: 1 | 2 | 3) => t.mutation(cases.ignoreThem, { ...owner, seenTape });
  await skip(1);
  expect(await kinds()).toEqual(["opening"]);
  await advance(8_000);
  await skip(2);
  expect((await read())?.deadlineAt).toBe(row.story.deadlineAt);
  // Runtime validation still applies to untyped clients.
  for (const seenTape of [0, 1.5, 4]) {
    await expect(t.mutation(cases.ignoreThem, { ...owner, seenTape: seenTape as 1 | 2 | 3 })).rejects.toThrow();
  }
  await Promise.all([skip(1), skip(1)]);
  expect(await kinds()).toEqual(demoEvents.slice(0, 4));
  const now = (await history()).at(-1)!.at;
  expect((await read())?.deadlineAt).toBe(now + 45_000);
  await t.run(async ctx => {
    for (const id of row.jobs) {
      const old = await ctx.db.system.get("_scheduled_functions", id);
      if (old && old.scheduledTime > Date.now() && old.scheduledTime <= row.story.deadlineAt) {
        expect(old.state.kind).toBe("canceled");
      }
    }
    const pending = (await ctx.db.get(caseId))!.jobs;
    const due = await Promise.all(pending.map(async id => {
      const job = await ctx.db.system.get("_scheduled_functions", id);
      expect(job?.state.kind).toBe("pending");
      return job!.scheduledTime;
    }));
    expect(due.sort((a, b) => a - b)).toEqual([now + 18_000, now + 31_500, now + 45_000, row.story.startAt + day]);
  });
  await skip(2);
  await skip(1);
  await skip(2);
  expect((await read())?.deadlineAt).toBe((await history()).at(-1)!.at + 13_500);
  for (const action of [
    { type: "aside" }, { type: "tape", tape: 2 }, { type: "warning" },
    { type: "tape", tape: 3 }, { type: "deadline" },
  ] as const) {
    await t.mutation(internal.schedule.tick, { caseId, action, startAt: row.story.startAt });
    await t.mutation(internal.schedule.tick, { caseId, action });
  }
  expect(await kinds()).toEqual(demoEvents.slice(0, 6));
  await skip(3);
  const joined = await read();
  expect(joined).toMatchObject({ status: "joined", deadlineAt: (await history()).at(-1)!.at });
  await advance(1);
  await skip(3);
  expect(await read()).toEqual(joined);
  expect(await kinds()).toEqual(demoEvents);
  await submit("proof-clean");
  await advance(90_000);
  expect(await read()).toMatchObject({ status: "freed", release: "wonBack", missedTapes: [] });
  expect(await kinds()).toEqual([...demoEvents, "wonBack"]);
});

it("leaves the clock and proof unchanged during a check and after a release", async () => {
  const { t, owner, pending, judge, advance, read, kinds } = await start();
  await advance(8_000);
  const id = await pending();
  const checking = await read();
  await t.mutation(cases.ignoreThem, { ...owner, seenTape: 1 });
  expect(await read()).toEqual(checking);
  await judge(id);
  const freed = await read();
  expect(freed?.status).toBe("freed");
  await t.mutation(cases.ignoreThem, { ...owner, seenTape: 1 });
  await advance(90_000);
  expect(await read()).toEqual(freed);
  expect(await kinds()).toEqual(["opening", "tape1", "accepted"]);
});

it("cannot skip a non-demo case, even with a sample toy", async () => {
  const { t, owner, advance, read, kinds } = await start(sample.toy, false);
  await advance(8_000);
  const before = await read();
  await t.mutation(cases.ignoreThem, { ...owner, seenTape: 1 });
  expect(await read()).toEqual(before);
  expect(await kinds()).toEqual(["opening", "tape1"]);
});

it("keeps demo file cleanup anchored to creation across all three skips", async () => {
  const { t, owner, caseId, row, advance, read, kinds } = await start(uploaded);
  for (const seenTape of [1, 2, 3] as const) {
    await advance(8_000);
    await t.mutation(cases.ignoreThem, { ...owner, seenTape });
  }
  await advance(row.story.startAt + day - Date.now() - 1);
  await t.mutation(internal.schedule.deleteDemo, { caseId });
  expect(await kinds()).toEqual(demoEvents);
  expect((await read())?.status).toBe("joined");
  expect(await t.run(ctx => ctx.db.system.query("_storage").first())).toBeTruthy();
  await advance(1);
  expect(await read()).toBeNull();
  expect(await kinds()).toEqual([]);
  expect(await t.run(ctx => ctx.db.system.query("_storage").first())).toBeNull();
});
