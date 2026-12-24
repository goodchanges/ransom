import { readFileSync } from "node:fs";
import { convexTest } from "convex-test";
import { afterEach, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { samples } from "../src/samples";

const modules = import.meta.glob("../convex/**/*.ts");
const jpeg = (name: string) => new Uint8Array(readFileSync(`public/samples/${name}.jpg`)).buffer;

afterEach(() => { vi.useRealTimers(); });

async function startRealCase() {
  vi.useFakeTimers();
  vi.setSystemTime(Date.UTC(2026, 11, 24));
  const t = convexTest(schema, modules);
  const ticket = await t.mutation(internal.cases.stageToy, { jpeg: jpeg("toy-2") });
  const owner = await t.mutation(api.cases.create, {
    toy: { ticket, mouth: samples[1].mouth }, toyName: "Buttons", chore: "Clean my desk",
    demo: false, durationMs: 3 * 86_400_000,
  });
  const row = (await t.run(ctx => ctx.db.query("cases").unique()))!;
  const caseId = row._id;
  const due = row.story.deadlineAt + 30 * 86_400_000;
  const jobs = await t.run(ctx => Promise.all(row.jobs.map(id => ctx.db.system.get("_scheduled_functions", id))));
  const cleanup = jobs.filter(job => job?.name === "schedule:deleteReal");
  expect(cleanup).toMatchObject([{ scheduledTime: due, state: { kind: "pending" }, args: [{ caseId }] }]);
  const read = () => t.query(api.cases.get, { viewToken: owner.viewToken });
  const remove = () => t.mutation(internal.schedule.deleteReal, { caseId });
  return { t, row, owner, due, read, remove, cleanupId: cleanup[0]!._id };
}

it("keeps a real web case until 30 days after its deadline, then removes its history and both photos", async () => {
  const { t, row, owner, due, read, remove } = await startRealCase();
  // A 30-day timeout exceeds the JS timer range. Verify the scheduler entry
  // above and invoke the registered mutations directly at each wall time.
  vi.setSystemTime(row.story.deadlineAt - 1000);
  await t.mutation(internal.schedule.tick, {
    caseId: row._id, startAt: row.story.startAt, action: { type: "tape", tape: 3 },
  });
  vi.setSystemTime(row.story.deadlineAt);
  await t.mutation(internal.schedule.tick, {
    caseId: row._id, startAt: row.story.startAt, action: { type: "deadline" },
  });
  vi.setSystemTime(due - 30_000);
  await t.mutation(internal.cases.startProof, { ...owner, jpeg: jpeg("proof-clean") });
  vi.setSystemTime(due - 1);
  await remove();
  expect(await read()).toMatchObject({ status: "joined", toyPhoto: expect.any(String) });
  await t.query(async ctx => {
    expect(await ctx.db.query("tapes").collect()).toHaveLength(3);
    expect(await ctx.db.system.query("_storage").collect()).toHaveLength(2);
  });

  vi.setSystemTime(due);
  await remove();
  expect(await read()).toBeNull();
  await t.run(async ctx => {
    for (const table of ["cases", "events", "tapes", "proofPhotos"] as const) {
      expect(await ctx.db.query(table).first()).toBeNull();
    }
    expect(await ctx.db.system.query("_storage").first()).toBeNull();
  });
  await remove();
});

it("End case cancels the 30-day job and deletes the uploaded toy immediately", async () => {
  const { t, owner, due, cleanupId, read, remove } = await startRealCase();
  await t.mutation(api.cases.end, owner);
  await t.run(async ctx => {
    const job = await ctx.db.system.get("_scheduled_functions", cleanupId);
    expect(job?.state.kind).toBe("canceled");
    expect(await ctx.db.system.query("_storage").first()).toBeNull();
  });
  expect(await read()).toBeNull();
  vi.setSystemTime(due);
  await remove();
  expect(await read()).toBeNull();
});
