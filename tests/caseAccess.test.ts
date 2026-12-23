import { readFileSync } from "node:fs";
import { convexTest } from "convex-test";
import { afterEach, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.ts");
const sample = {
  toy: { sample: "toy-2" }, toyName: "Buttons", chore: "clean my desk", demo: true,
} as const;
const jpeg = (name: string) => new Uint8Array(readFileSync(`public/samples/${name}.jpg`)).buffer;
const upload = { jpeg: jpeg("toy-2"), mouth: { x: 0.5, y: 0.385, width: 0.068 } };
const proof = jpeg("proof-clean");
const cases = api.cases;

function setup() {
  vi.useFakeTimers();
  vi.setSystemTime(Date.UTC(2026, 11, 24));
  return convexTest(schema, modules);
}

afterEach(() => {
  vi.useRealTimers();
});

it.each(["missing", "another case's"])("rejects %s owner credentials on every case change", async mode => {
  const t = setup();
  const owner = await t.mutation(cases.create, sample);
  const other = await t.mutation(cases.create, sample);
  const view = { viewToken: owner.viewToken };
  // Exercise a malformed client request even though the typed client requires ownerToken.
  const outsider = mode === "missing" ? view as typeof owner : { ...view, ownerToken: other.ownerToken };

  await expect(t.mutation(cases.end, outsider)).rejects.toThrow();
  await expect(t.mutation(cases.setBoard, { ...outsider, onBoard: true })).rejects.toThrow();
  await expect(t.mutation(cases.submitProof, { ...outsider, sample: "proof-clean" })).rejects.toThrow();
  await expect(t.mutation(internal.cases.startProof, { ...outsider, jpeg: proof })).rejects.toThrow();
  expect(await t.query(cases.board, {})).toEqual([]);
  expect(await t.run(ctx => ctx.db.system.query("_storage").first())).toBeNull();

  // Test authorization when the owner would actually be eligible for each change.
  for (const photo of ["proof-messy", "proof-no-spoon"] as const) {
    await t.mutation(cases.submitProof, { ...owner, sample: photo });
    await vi.advanceTimersByTimeAsync(1);
    await t.finishInProgressScheduledFunctions();
  }
  await expect(t.mutation(cases.ignoreThem, { ...outsider, seenTape: 1 })).rejects.toThrow();
  await expect(t.mutation(cases.honour, outsider)).rejects.toThrow();
  expect(await t.query(cases.get, view)).toMatchObject({ status: "held", tries: 2 });
  await t.mutation(cases.honour, owner);
  await expect(t.mutation(cases.sharePapers, outsider)).rejects.toThrow();
  await expect(t.mutation(cases.sharePapers, owner)).resolves.toHaveProperty("shareToken");
});

it("keeps the pending check, proof file, Telegram identity and owner private", async () => {
  const t = setup();
  const owner = await t.mutation(cases.create, sample);
  const view = { viewToken: owner.viewToken };
  const { checkId } = await t.mutation(internal.cases.startProof, { ...owner, jpeg: proof });
  const telegramId = "private-telegram-fixture";
  const { file, url } = await t.run(async ctx => {
    const target = await ctx.db.query("cases").withIndex("by_view", q => q.eq("viewToken", view.viewToken)).unique();
    await ctx.db.insert("channels", { caseId: target!._id, telegramId });
    const photo = await ctx.db.query("proofPhotos").unique();
    return { file: photo!.file, url: await ctx.storage.getUrl(photo!.file) };
  });
  expect(url).toBeTruthy();
  const snapshot = await t.query(cases.get, view);
  const history = await t.query(cases.events, view);
  expect(snapshot).toMatchObject({ toyName: sample.toyName });
  expect(history.length).toBeGreaterThan(0);
  const visible = JSON.stringify([snapshot, history]);
  for (const secret of [owner.ownerToken, checkId, telegramId, file, url!]) {
    expect(visible).not.toContain(secret);
  }
  expect(visible).not.toMatch(/ownerToken|ownerHash|telegramId|proofPhoto|proofUrl|shareToken/i);
});

it("publishes only the opt-in board fields and keeps the three tokens separate", async () => {
  const t = setup();
  const owner = await t.mutation(cases.create, sample);
  const { viewToken, ownerToken } = owner;
  expect(viewToken).not.toBe(ownerToken);
  expect(await t.query(cases.board, {})).toEqual([]);
  await t.mutation(cases.setBoard, { ...owner, onBoard: true });
  expect(await t.query(cases.board, {})).toEqual([{
    toyName: "Buttons", status: "held", startAt: Date.now(), deadlineAt: Date.now() + 90_000,
  }]);
  await t.mutation(cases.setBoard, { ...owner, onBoard: false });
  expect(await t.query(cases.board, {})).toEqual([]);
  await expect(t.mutation(cases.sharePapers, owner)).rejects.toThrow();
  await t.mutation(cases.submitProof, { ...owner, sample: "proof-clean" });
  await vi.advanceTimersByTimeAsync(1);
  await t.finishInProgressScheduledFunctions();
  const { shareToken } = await t.mutation(cases.sharePapers, owner);
  expect(new Set([viewToken, ownerToken, shareToken]).size).toBe(3);
  expect(await t.query(cases.get, { viewToken: shareToken })).toBeNull();
  expect(await t.query(cases.get, { viewToken: ownerToken })).toBeNull();
  expect(await t.query(cases.papers, { shareToken: viewToken })).toBeNull();
  expect(await t.query(cases.papers, { shareToken: ownerToken })).toBeNull();
  const papers = await t.query(cases.papers, { shareToken });
  expect(papers).toMatchObject({ toyName: "Buttons" });
  expect(JSON.stringify(papers)).not.toContain(ownerToken);
  expect(JSON.stringify(papers)).not.toContain(viewToken);
  expect(JSON.stringify(await t.query(cases.get, { viewToken }))).not.toContain(shareToken);
  await t.mutation(cases.end, owner);
  expect(await t.query(cases.papers, { shareToken })).toBeNull();
});

it("enforces real-case duration bounds and rejects invalid text or uploads before storing them", async () => {
  const t = setup();
  const min = 15 * 60_000;
  const max = 7 * 86_400_000;
  for (const durationMs of [min - 1, max + 1, min + 0.5, NaN, Infinity]) {
    await expect(t.mutation(cases.create, { ...sample, demo: false, durationMs })).rejects.toThrow();
  }
  for (const invalid of [
    { chore: " \t " }, { chore: "x".repeat(1024) }, { toyName: " " }, { toyName: "x".repeat(1024) },
    { toy: { ...upload, mouth: { ...upload.mouth, x: NaN } } },
    { toy: { ...upload, mouth: { ...upload.mouth, x: 0.99 } } },
    { toy: { ...upload, jpeg: new ArrayBuffer(8) } },
  ]) {
    await expect(t.mutation(cases.create, { ...sample, ...invalid } as typeof sample)).rejects.toThrow();
  }
  expect(await t.run(ctx => ctx.db.query("cases").first())).toBeNull();
  expect(await t.run(ctx => ctx.db.system.query("_storage").first())).toBeNull();
  for (const durationMs of [min, max]) {
    const { viewToken } = await t.mutation(cases.create, { ...sample, demo: false, durationMs });
    const state = (await t.query(cases.get, { viewToken }))!;
    expect(state.deadlineAt - state.startAt).toBe(durationMs);
  }
});

it.each([
  { operation: "case creation", toy: sample.toy, limit: 10 },
  { operation: "photo upload", toy: upload, limit: 4 },
])("limits anonymous $operation per address and resets the window", async ({ toy, limit }) => {
  const t = setup();
  const first = t.withRequestMetadata({ ip: "192.0.2.1" });
  const second = t.withRequestMetadata({ ip: "192.0.2.2" });
  const run = (client: typeof first) => "jpeg" in toy
    ? client.mutation(internal.cases.stageToy, { jpeg: toy.jpeg })
    : client.mutation(cases.create, { ...sample, toy });
  for (let i = 0; i < limit; i++) await run(first);
  await expect(run(first)).rejects.toThrow();
  await expect(run(second)).resolves.toBeTruthy();
  vi.setSystemTime(Date.now() + 60_000);
  await expect(run(first)).resolves.toBeTruthy();
});

it("never accepts an unchecked JPEG, storage ID or invented approval through public creation", async () => {
  const t = setup();
  const fake = crypto.randomUUID();
  for (const toy of [upload, { sample: "toy-1", ...upload }, { ticket: fake, mouth: upload.mouth },
    { file: fake, mouth: upload.mouth }, { ...upload, checked: true }]) {
    await expect(t.mutation(cases.create, { ...sample, toy: toy as unknown as typeof sample.toy })).rejects.toThrow();
  }
  expect(await t.run(ctx => ctx.db.query("cases").first())).toBeNull();
  expect(await t.run(ctx => ctx.db.system.query("_storage").first())).toBeNull();
});

it("binds a single-use approval to the sanitized file and expires abandoned uploads", async () => {
  const t = setup();
  const original = new Uint8Array(upload.jpeg);
  const gps = new TextEncoder().encode("Exif\0\0GPSLatitude:Gone");
  const dirty = new Uint8Array([255, 216, 255, 225, 0, gps.length + 2, ...gps, ...original.subarray(2)]);
  const ticket = await t.mutation(internal.cases.stageToy, { jpeg: dirty.buffer });
  const args = { ...sample, toy: { ticket, mouth: upload.mouth } };
  const create = (changes: Record<string, unknown>) =>
    t.mutation(cases.create, { ...args, toy: { ...args.toy, ...changes } });
  await expect(create({ jpeg: proof })).rejects.toThrow();
  await expect(create({ mouth: { ...upload.mouth, x: 1 } })).rejects.toThrow();
  await create({});
  await expect(create({})).rejects.toThrow();
  const row = (await t.run(ctx => ctx.db.query("cases").unique()))!;
  const stored = await t.run(async ctx => (await ctx.storage.get(row.toyFile!))!.arrayBuffer());
  expect(Buffer.from(stored).equals(Buffer.from(original))).toBe(true);
  const abandoned = await t.mutation(internal.cases.stageToy, { jpeg: upload.jpeg });
  await vi.advanceTimersByTimeAsync(15 * 60_000 + 10);
  await t.finishInProgressScheduledFunctions();
  await expect(create({ ticket: abandoned })).rejects.toThrow();
  expect(await t.run(ctx => ctx.db.query("checkedToys").first())).toBeNull();
  expect(await t.run(ctx => ctx.db.system.query("_storage").collect())).toHaveLength(1);
});
