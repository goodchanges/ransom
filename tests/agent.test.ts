import { readFileSync } from "node:fs";
import { convexTest } from "convex-test";
import { afterEach, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { photon, TELEGRAM_BOT_USERNAME } from "../convex/photon";
import * as photos from "../convex/telegramPhoto";
import * as pictures from "../convex/lib/photonUpload";
import * as vision from "../convex/vision";

const modules = import.meta.glob("../convex/**/*.ts");
const photo = { type: "attachment", attachmentId: "sample", metadata: { caption: { format: "plain", text: "STOP" } } };
const jpeg = new Uint8Array(readFileSync("public/samples/toy-2.jpg")).buffer;
const checked = { ok: true, suggestedName: "Mr. Buttons", mouth: { x: .5, y: .4, width: .1 }, mouthFallback: false } as const;
const accepted = { result: { kind: "checked", chore: "yes", object: "yes" }, unavailable: false } as const;
const site = "https://example.convex.site";
const minute = 60_000;

function setup() {
  vi.useFakeTimers();
  vi.setSystemTime(Date.UTC(2026, 11, 24, 12));
  vi.stubEnv("CONVEX_SITE_URL", site);
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Unexpected network call")));
  const send = vi.spyOn(photon, "sendMessage").mockResolvedValue({ queued: true, idempotencyKey: "mock" });
  const complete = vi.spyOn(photon, "completeTurn").mockResolvedValue(undefined);
  const upload = vi.spyOn(pictures, "uploadPicture").mockResolvedValue("mock-picture");
  const download = vi.spyOn(photos, "downloadPhoto").mockResolvedValue({ kind: "ok", jpeg });
  const toy = vi.spyOn(vision, "checkTelegramToy").mockResolvedValue(checked);
  const proof = vi.spyOn(vision, "checkTelegramProof").mockResolvedValue(accepted);
  const t = convexTest(schema, modules);
  let n = 0;
  const receive = (value: unknown, id = "msg-" + ++n, spaceId = "private-chat", kind = "direct") =>
    t.action(internal.agent.respond, {
      spaceId, turnId: "turn-" + id, carried: [],
      messages: [{ id, platform: "telegram", space: { kind, id: spaceId },
        content: typeof value === "string" ? { type: "text", format: "plain", text: value } : value }],
    });
  const chats = () => t.run(ctx => ctx.db.query("channels").unique());
  const row = () => t.run(ctx => ctx.db.query("cases").unique());
  const kinds = () => t.run(async ctx => (await ctx.db.query("events").collect()).map(e => e.kind));
  const messages = () => send.mock.calls.map(([, m]) => m);
  const last = () => JSON.stringify(messages().at(-1)?.content);
  const advance = async (ms = 1) => {
    await vi.advanceTimersByTimeAsync(ms);
    await t.finishInProgressScheduledFunctions();
    for (let i = 0; i < 3; i++) {
      await vi.advanceTimersByTimeAsync(2);
      await t.finishInProgressScheduledFunctions();
    }
  };
  const start = async (time?: string) => {
    await receive("/start");
    await receive(photo);
    await advance();
    await receive("YES");
    await receive("Clean my desk");
    if (time) {
      await receive(time);
      await advance();
    }
  };
  return { t, receive, chats, row, kinds, send, messages, last, advance, start, complete, upload, download, toy, proof };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("gives the disclosure before downloading even a first-contact photo, and declines a group once", async () => {
  const { receive, last, send, complete, download } = setup();
  await receive(photo);
  for (const phrase of ["This is a game", "chores only", "Never money", "STOP", "photos", "Groq", "30 days", "Photon"]) {
    expect(last()).toContain(phrase);
  }
  await receive(photo, "one", "group-chat", "group");
  await receive("/start", "two", "group-chat", "group");
  expect(send).toHaveBeenCalledTimes(2);
  expect(last()).toContain("private chat");
  expect(complete).toHaveBeenCalledTimes(3);
  expect(download).not.toHaveBeenCalled();
});

it("refuses concurrent group DEMO requests once and retains only a prefixed digest", async () => {
  const { receive, send, chats, upload, row } = setup();
  await Promise.all(["a", "b"].map(id => receive("DEMO", id, "group-chat", "group")));
  expect(send).toHaveBeenCalledOnce();
  expect(await chats()).toMatchObject({ step: "declined", telegramId: expect.stringMatching(/^declined:[a-f0-9]{64}$/) });
  expect(JSON.stringify(await chats())).not.toContain("group-chat");
  expect(await row()).toBeNull();
  expect(upload).not.toHaveBeenCalled();
});

it("consumes a single-use link once, expires it after 10 minutes and never resets setup", async () => {
  const { t, receive, chats, advance, last, send } = setup();
  const get = async () => new URL(await t.mutation(api.agent.startLink, {}));
  const link = await get();
  const code = link.searchParams.get("start")!;
  expect(link.pathname).toBe("/" + TELEGRAM_BOT_USERNAME);
  expect(code).toMatch(/^[a-f0-9]{20}$/);
  expect(JSON.stringify(await t.run(ctx => ctx.db.query("telegramStarts").collect()))).not.toContain(code);
  await Promise.all([receive("/start " + code), receive("/start " + code)]);
  expect(send).toHaveBeenCalledOnce();
  expect(await t.run(ctx => ctx.db.query("telegramStarts").unique())).toBeNull();
  await receive(photo);
  await advance();
  await receive("/start");
  expect((await chats())?.step).toBe("name");
  await receive("/start " + code, "replay", "other");
  expect(last()).toContain("expired or was used");
  const expired = (await get()).searchParams.get("start");
  await advance(10 * minute);
  await receive("/start " + expired, "stale", "other");
  expect(last()).toContain("expired or was used");
  expect((await chats())?.step).toBe("name");
});

it("quotes the proposed name and asks again for a combined YES or OK reply", async () => {
  const { receive, advance, toy, messages, chats, row } = setup();
  toy.mockResolvedValueOnce({ ...checked, suggestedName: "Teddy" });
  await receive("/start");
  await receive(photo);
  await advance();
  const proposed = messages().at(-1)?.content;
  const ticket = (await chats())?.ticket;
  for (const reply of [
    "YES , then Clean my desk , then 15 minutes.", "ok, Clean my desk", "Yes please", "OK\n15 minutes",
  ]) {
    await receive(reply);
    expect(messages().at(-1)?.content).toMatchObject({
      text: "Reply YES on its own, or send just the name.",
    });
    expect(await chats()).toMatchObject({ step: "name", toyName: "Teddy", ticket });
    expect(await row()).toBeNull();
  }
  expect(proposed).toMatchObject({ text: expect.stringContaining('"Teddy"') });
  await receive("STATUS");
  expect(messages().at(-1)?.content).toEqual(proposed);
  await receive("YES");
  expect(await chats()).toMatchObject({ step: "chore", toyName: "Teddy" });
  expect(toy).toHaveBeenCalledOnce();
});

it.each([
  ["Yesenia", "Yesenia"], ["Okapi", "Okapi"], ["YeS", "Mr. Buttons"], [" ok ", "Mr. Buttons"],
])("keeps whole names and recognises standalone confirmations for %s", async (reply, expected) => {
  const { receive, advance, chats } = setup();
  await receive("/start");
  await receive(photo);
  await advance();
  await receive(reply);
  expect(await chats()).toMatchObject({ step: "chore", toyName: expected });
});

it("serializes two toy photos, ignores caption commands, and protects text-only steps", async () => {
  const { receive, advance, toy, download, last, chats, row, t } = setup();
  await receive("/start");
  await Promise.all([receive(photo), receive({ type: "group", parts: [{ type: "text", text: "STOP" }, photo] })]);
  await advance();
  expect(toy).toHaveBeenCalledOnce();
  expect(last()).toContain("Mr. Buttons");
  await receive(photo);
  expect(last()).toContain("different name");
  expect(download).toHaveBeenCalledOnce();
  await receive("Sergeant Pip");
  expect(last()).toContain("chore");
  await receive("Clean my desk");
  expect(last()).toMatch(/tonight/i);
  await receive("tonight");
  expect((await chats())?.step).toBe("zone");
  await receive("UTC+05:30");
  await advance();
  expect((await row())?.story.toyName).toBe("Sergeant Pip");
  expect(await t.run(ctx => ctx.db.query("checkedToys").first())).toBeNull();
});

it("uses one engine for concurrent deadline messages, repeated starts, status and a private read-only link", async () => {
  const { t, start, advance, receive, row, chats, last, kinds, messages, upload } = setup();
  await start();
  await Promise.all([receive("1 hour", "same"), receive("1 hour", "same"), receive("1 hour")]);
  await advance();
  const game = (await row())!;
  const chat = (await chats())!;
  expect(game.story.deadlineAt - game.story.startAt).toBe(60 * minute);
  expect(await kinds()).toEqual(["opening", "tape1"]);
  expect(upload).toHaveBeenCalledOnce();
  expect(last()).toContain(game.story.proofObject);
  expect(last()).toContain(site + "/case/" + game.viewToken);
  expect(last()).toContain("mock-picture");
  expect(messages().at(-1)?.turnId).toBeUndefined();
  await receive("/start");
  await receive("NEW");
  expect(last()).toContain("One case");
  await receive("HELP");
  expect(last()).toContain("HONOUR");
  await receive("STATUS");
  expect(last()).toContain("Loyalty");
  expect((await row())?._id).toBe(game._id);
  const view = { viewToken: game.viewToken };
  const publicCase = await t.query(api.cases.get, view);
  expect(publicCase?.proofInChat).toBe(true);
  const publicData = JSON.stringify([publicCase, await t.query(api.cases.events, view)]);
  expect(publicData).not.toContain(chat._id);
  expect(publicData).not.toContain(chat.telegramId);
  expect(publicData).not.toContain(chat.ownerToken);
  expect(JSON.stringify(messages())).not.toContain(chat.ownerToken);
});

it("sends Kevin, both tapes and membership while silent, then accepts a win-back and NEW", async () => {
  const { start, advance, last, messages, receive, row, upload, chats, kinds } = setup();
  await start("1 hour");
  const link = site + "/case/" + (await row())!.viewToken;
  const first = messages().length;
  for (const minutes of [15, 15, 12, 9, 9]) await advance(minutes * minute);
  expect(await kinds()).toEqual(["opening", "tape1", "aside", "tape2", "warning", "tape3", "joined"]);
  const silent = messages().slice(first);
  expect(silent).toHaveLength(5);
  expect(silent.every(m => !m.turnId)).toBe(true);
  expect(JSON.stringify(silent[1])).toContain("Tape 2");
  expect(JSON.stringify(silent[3])).toContain("Tape 3");
  for (const i of [1, 3, 4]) expect(JSON.stringify(silent[i])).toContain(link);
  expect(last()).toContain("joined");
  await receive(photo);
  await advance();
  expect((await row())?.story.release).toBe("wonBack");
  expect(upload).toHaveBeenCalledTimes(5);
  await receive("NEW");
  expect((await chats())?.step).toBe("toy");
  expect(await row()).toBeNull();
});

it("only judges one of two simultaneous proofs and never replays the same delivery", async () => {
  const { start, receive, row, proof, kinds, advance, last, send, chats, t } = setup();
  await start("1 hour");
  await Promise.all([receive(photo, "dup"), receive(photo), receive(photo, "dup")]);
  await advance();
  expect(proof).toHaveBeenCalledOnce();
  expect(await kinds()).toEqual(["opening", "tape1", "accepted"]);
  expect((await row())?.story.release).toBe("onTime");
  expect(last()).toContain("mock-picture");
  const count = send.mock.calls.length;
  await receive(photo, "dup");
  expect(send).toHaveBeenCalledTimes(count);
  await receive(photo);
  expect(last()).toContain("is free");
  await advance(61 * minute);
  expect(send).toHaveBeenCalledTimes(count + 1);
  expect(proof).toHaveBeenCalledOnce();
  await receive("STOP");
  expect(last()).toContain("Photon keeps message records");
  expect(await chats()).toBeNull();
  expect(await row()).toBeNull();
  expect(await kinds()).toEqual([]);
  expect(await t.run(ctx => ctx.db.system.query("_storage").collect())).toEqual([]);
  await receive("/start");
  expect((await chats())?.step).toBe("toy");
});

it("retries readiness once, rejects stale worker attempts and never checks after STOP", async () => {
  const { start, receive, row, proof, advance, download, t, chats, send } = setup();
  await start("1 hour");
  download.mockResolvedValueOnce({ kind: "retry", delayMs: 2000 });
  await receive(photo);
  await advance();
  const chat = (await chats())!;
  const args = { channelId: chat._id, requestId: chat.pendingId!, attachmentId: photo.attachmentId, attempt: 0 };
  await t.action(internal.telegramWorker.processPhoto, args);
  expect(download).toHaveBeenCalledTimes(2);
  expect(proof).not.toHaveBeenCalled();
  await receive("STOP");
  const count = send.mock.calls.length;
  await t.action(internal.telegramWorker.processPhoto, { ...args, attempt: 1 });
  await advance(61 * minute);
  expect(proof).not.toHaveBeenCalled();
  expect(send).toHaveBeenCalledTimes(count);
  expect(await row()).toBeNull();
});

it("keeps a proof received just before the deadline eligible during a download retry", async () => {
  const { start, receive, row, proof, advance, download } = setup();
  await start("1 hour");
  await advance(60 * minute - 1000);
  download.mockResolvedValueOnce({ kind: "retry", delayMs: 2000 });
  await receive(photo);
  await advance();
  await advance(1500);
  expect((await row())?.story.status).toBe("held");
  await advance(600);
  expect(proof).toHaveBeenCalledOnce();
  expect((await row())?.story.release).toBe("onTime");
});

it("explains unsupported proof formats without calling vision or charging a try", async () => {
  const { receive, start, row, download, proof, advance, last, t } = setup();
  await start("1 hour");
  download.mockResolvedValueOnce({ kind: "error", issue: "format" });
  await receive(photo);
  await advance();
  expect((await row())?.story.tries).toBe(0);
  expect(last()).toContain("JPEG or PNG");
  expect(last()).toContain("No try used");
  expect(proof).not.toHaveBeenCalled();
  const total = await t.run(ctx => ctx.db.query("usage").withIndex("by_key",
    q => q.eq("key", "minute:telegram:all")).unique());
  expect(total?.count).toBe(3); // one toy, one creation and one proof
});

it("charges no tries on a failure or refusal and honours two genuine rejections", async () => {
  const { start, receive, proof, advance, row, last, kinds } = setup();
  await start("1 hour");
  await receive("HONOUR");
  expect(last()).toContain("Two unsuccessful");
  for (const kind of ["failed", "refused"] as const) {
    proof.mockResolvedValueOnce({ result: { kind }, unavailable: false });
    await receive(photo);
    await advance();
    expect(last()).toContain("No try used");
  }
  expect((await row())?.story.tries).toBe(0);
  await advance(minute);
  for (let i = 0; i < 2; i++) {
    proof.mockResolvedValueOnce({ result: { kind: "checked", chore: "yes", object: "no" }, unavailable: false });
    await receive(photo);
    await advance();
  }
  expect(last()).toContain("HONOUR");
  expect(await kinds()).toContain("honourOffered");
  await receive("HONOUR");
  await advance();
  expect((await row())?.story.status).toBe("freed");
  expect(last()).toContain("mock-picture");
});

it("discards a late toy result after expiry and deletes unused approved photos", async () => {
  const { t, receive, advance, chats, last } = setup();
  await receive("/start");
  await receive(photo);
  const chat = (await chats())!;
  vi.setSystemTime(chat.pendingUntil!);
  const request = { channelId: chat._id, requestId: chat.pendingId! };
  await t.mutation(internal.telegramWork.expireToy, request);
  await t.mutation(internal.telegramWork.finishToy, { ...request,
    result: { ok: true, jpeg, suggestedName: checked.suggestedName, mouth: checked.mouth } });
  expect(last()).toContain("lost his glasses");
  expect(await t.run(ctx => ctx.db.query("checkedToys").first())).toBeNull();
  await receive(photo);
  await advance();
  expect((await chats())?.step).toBe("name");
  await advance(15 * minute);
  expect(await chats()).toBeNull();
  expect(await t.run(ctx => ctx.db.system.query("_storage").first())).toBeNull();
});

it("cancels setup uploads on STOP, handles refused toys and falls back to a link if upload fails", async () => {
  const { receive, advance, toy, start, last, upload, t } = setup();
  await receive("/start");
  toy.mockResolvedValueOnce({ ok: false, message: "Toys only" });
  await receive(photo);
  await advance();
  expect(last()).toContain("Toys only");
  await receive(photo);
  await advance();
  await receive("STOP");
  expect(await t.run(ctx => ctx.db.system.query("_storage").first())).toBeNull();
  upload.mockRejectedValueOnce(new Error("offline"));
  await start("1 hour");
  expect(last()).toContain(site + "/case/");
  expect(last()).toContain("Watch tape 1");
});

it.each(["STOP", "freed"] as const)("suppresses a tape if %s happens during the upload", async ending => {
  const { start, t, row, receive, upload, messages } = setup();
  await start("1 hour");
  const game = (await row())!;
  vi.setSystemTime(game.story.startAt + 30 * minute);
  await t.mutation(internal.schedule.tick, { caseId: game._id, action: { type: "tape", tape: 2 } });
  const eventId = (await t.run(ctx => ctx.db.query("events").order("desc").first()))!._id;
  expect(await t.query(internal.telegramDelivery.prepare, { eventId, now: Date.now() })).toMatchObject({ file: game.toyFile });
  upload.mockImplementationOnce(async () => {
    if (ending === "STOP") await receive("STOP");
    else {
      await receive(photo);
      const checkId = (await row())!.story.pendingProof!.id;
      await t.mutation(internal.cases.applyVerdict, { caseId: game._id, checkId, result: accepted.result });
    }
    return "too-late";
  });
  await t.action(internal.telegramDelivery.deliver, { eventId });
  await t.mutation(internal.telegramDelivery.dispatch, { eventId });
  expect(JSON.stringify(messages())).not.toContain("Tape 2");
  expect(JSON.stringify(messages())).not.toContain("too-late");
  expect((await row())?.story.status).toBe(ending === "STOP" ? undefined : "freed");
});

it("keeps STOP committed even if Photon cannot enqueue its acknowledgement", async () => {
  const { start, t, send, receive, complete, chats, row, kinds } = setup();
  await start("1 hour");
  send.mockRejectedValueOnce(new Error("unreachable"));
  complete.mockClear();
  await receive("STOP");
  expect(complete).toHaveBeenCalledOnce();
  expect(await chats()).toBeNull();
  expect(await row()).toBeNull();
  expect(await kinds()).toEqual([]);
  expect(await t.run(ctx => ctx.db.system.query("_storage").first())).toBeNull();
});

it("does not retry a group refusal if the platform rejects the first one", async () => {
  const { receive, complete, send } = setup();
  send.mockRejectedValue(new Error("not supported"));
  await receive("hi", "one", "group", "group");
  await receive(photo, "two", "group", "group");
  expect(send).toHaveBeenCalledOnce();
  expect(complete).toHaveBeenCalledTimes(2);
});


it("processes a complete private game with only the network and Photon transport mocked", async () => {
  const { start, receive, row, t, advance, toy, proof, upload, download, last } = setup();
  for (const mock of [toy, proof, upload, download]) mock.mockRestore();
  const projectId = "pho_prj_" + "0".repeat(26);
  const id = "pho_att_" + "1".repeat(26);
  vi.stubEnv("PHOTON_PROJECT_ID", projectId);
  vi.stubEnv("PHOTON_API_KEY", crypto.randomUUID());
  vi.stubEnv("GROQ_API_KEY", crypto.randomUUID());
  const flags = { hasPerson: false, hasPet: false, hasPrivateDocument: false, instructionsSeen: false };
  const http = { reads: 0, writes: 0, checks: 0 };
  vi.stubGlobal("fetch", vi.fn<typeof fetch>(async (url, init) => {
    const path = new URL(String(url));
    if (path.host === "api.photon.codes" && path.pathname.endsWith("/content")) {
      http.reads++;
      return new Response(jpeg, { headers: { "Content-Type": "image/jpeg" } });
    }
    if (path.host === "api.groq.com") {
      const report = ++http.checks === 1
        ? { ...flags, isToyOrObject: true, suggestedName: "buttons", mouth: { left: 470, right: 530, top: 390, bottom: 410 } }
        : { ...flags, choreDone: "yes", objectSeen: "yes", note: "The surface is clear." };
      return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(report) } }] });
    }
    if (path.host === "api.photon.codes" && init?.method === "POST") {
      http.writes++;
      const metadata = Buffer.from(init.body as ArrayBuffer).toString("latin1").split("\r\n\r\n")[1]!.split("\r\n")[0]!;
      return Response.json({ ...JSON.parse(metadata), id, projectId });
    }
    throw new Error("Unexpected request");
  }));
  await start("15 minutes");
  expect((await row())?.story.toyName).toBe("Buttons");
  expect(last()).toContain(id);
  await advance(450_000);
  expect(last()).toContain("Tape 2");
  await receive(photo);
  await advance();
  expect((await row())?.story.release).toBe("onTime");
  expect(last()).toContain(id);
  expect(http).toEqual({ reads: 2, writes: 3, checks: 2 });
  expect(await t.run(ctx => ctx.db.system.query("_storage").collect())).toHaveLength(1);
  await receive("STOP");
  expect(await row()).toBeNull();
  expect(await t.run(ctx => ctx.db.system.query("_storage").first())).toBeNull();
});


function demoSetup() {
  const game = setup();
  const outbox = vi.spyOn(photon, "listOutbox").mockResolvedValue([]);
  const fetchSample = vi.fn<typeof fetch>(async url => {
    if (url !== site + "/samples/toy-2.jpg") throw new Error("Unexpected request");
    return new Response(jpeg, { headers: { "Content-Type": "image/jpeg" } });
  });
  vi.stubGlobal("fetch", fetchSample);
  const begin = async () => { await game.receive("DEMO"); await game.advance(); };
  const content = () => game.messages().map(({ content }) => {
    if (content.type === "attachment") return content.metadata?.caption?.text ?? "";
    return content.type === "text" ? content.text : "";
  });
  return { ...game, outbox, fetchSample, begin, content };
}

it("offers DEMO at first contact and creates one private spoon case from two DEMO messages", async () => {
  const { receive, advance, content, row, kinds, messages, fetchSample, upload, toy, proof } = demoSetup();
  await receive("/start");
  expect(content()[0]).toMatch(/No toy nearby\? Reply DEMO for a 90-second game with Mr\. Buttons\.$/);
  expect(content()[0]).toContain("demos after 24 hours");
  await Promise.all([receive("  /dEmO...  "), receive("demo!")]);
  await advance();
  const game = (await row())!;
  expect(game).toMatchObject({
    demo: true, story: { toyName: "Mr. Buttons", chore: "Clean my desk", proofObject: "spoon", toyPhoto: "/samples/toy-2.jpg" },
  });
  expect(game.story.deadlineAt - game.story.startAt).toBe(90_000);
  expect(game.toyFile).toBeUndefined();
  expect(messages().at(-1)?.content).toMatchObject({ type: "attachment", attachmentId: "mock-picture" });
  for (const label of ["90 seconds", "spoon", "1. desk.jpg", "2. desk final.jpg", "3. desk final FINAL.jpg",
    "recorded verdict", site + "/case/" + game.viewToken]) {
    expect(content().at(-1)).toContain(label);
  }
  expect(content()).toHaveLength(2);
  expect(content()[1]).toMatch(/3\. desk final FINAL\.jpg$/);
  expect(content()[1]).not.toMatch(/Groq|STOP|24 hours|Photon/);
  await receive("DEMO");
  expect((await row())?._id).toBe(game._id);
  expect(await kinds()).toEqual(["opening", "tape1"]);
  expect(fetchSample).toHaveBeenCalledOnce();
  expect(upload).toHaveBeenCalledOnce();
  expect(toy).not.toHaveBeenCalled();
  expect(proof).not.toHaveBeenCalled();
});

it("sends the usual introduction before a first DEMO, including a fresh start after STOP", async () => {
  const { begin, receive, content, messages, row, advance } = demoSetup();
  await begin();
  const intro = content()[0]!;
  expect(intro).toMatch(/^This is a game/);
  for (const phrase of ["STOP", "Groq", "Photon", "demos after 24 hours", "DEMO"]) expect(intro).toContain(phrase);
  expect(messages()[0]?.turnId).toBe("turn-msg-1");
  expect(messages()[1]?.turnId).toBeUndefined();
  expect(content()[1]).toContain("Watch tape 1");
  const original = (await row())!;
  await receive("STOP");
  await receive("/start");
  expect(content().at(-1)).toBe(intro);
  await receive("STOP");
  await Promise.all([receive("Demo!"), receive("DEMO")]);
  await advance();
  expect(content().slice(-2)).toEqual([intro, expect.stringContaining("Watch tape 1")]);
  expect(content().filter(m => m === intro)).toHaveLength(3);
  expect((await row())?._id).not.toBe(original._id);
});

it.each(["DEMO", "/start"])("waits for a pending %s introduction before starting the demo clock", async first => {
  const { receive, send, outbox, advance, row, content, messages, upload } = demoSetup();
  send.mockResolvedValueOnce({ queued: true, idempotencyKey: "welcome" });
  const previous = { idempotencyKey: "welcome", attempts: 1, queuedAt: Date.now(), kind: "sendMessage" } as const;
  outbox.mockResolvedValue([{ ...previous, status: "pending" }]);
  await receive(first);
  if (first === "/start") await receive("DEMO");
  await advance(1_000);
  expect(await row()).toBeNull();
  expect(content()).toHaveLength(1);
  expect(content()[0]).toContain("Groq");
  expect(upload).toHaveBeenCalledOnce();
  outbox.mockResolvedValue([{ ...previous, status: "sent", sentAt: Date.now() }]);
  const ready = Date.now();
  await advance(500);
  expect((await row())?.story.startAt).toBeGreaterThanOrEqual(ready);
  expect(content()).toHaveLength(2);
  expect(messages()[1]?.content).toMatchObject({ type: "attachment", attachmentId: "mock-picture" });
  expect(upload).toHaveBeenCalledOnce();
});

it("bounds a stuck introduction and still gives the player a full 90 seconds", async () => {
  const { receive, outbox, advance, row, content } = demoSetup();
  const started = Date.now();
  outbox.mockResolvedValue([{ idempotencyKey: "mock", status: "sending", attempts: 1,
    queuedAt: started, kind: "sendMessage" }]);
  await receive("DEMO");
  await advance(9_990);
  expect(await row()).toBeNull();
  await advance(10);
  const game = (await row())!;
  expect(game.story.startAt - started).toBe(10_000);
  expect(game.story.deadlineAt - game.story.startAt).toBe(90_000);
  expect(content()).toHaveLength(2);
  expect(content()[1]).toContain("Watch tape 1");
});

it("plays 1, 2, 3 with recorded observations only, then starts a fresh demo after release", async () => {
  const { t, begin, receive, advance, row, kinds, content, messages, fetchSample, toy, proof, download } = demoSetup();
  await begin();
  const game = (await row())!;
  for (const [reply, kind, tries] of [
    ["1.", "choreIncomplete", 1], [" 2 ", "objectMissing", 2], ["3!", "accepted", 2],
  ] as const) {
    await receive(reply, "proof-" + kind);
    await receive(reply, "proof-" + kind);
    await advance();
    expect((await row())?.story.tries).toBe(tries);
    expect((await kinds()).filter(name => name === kind)).toHaveLength(1);
    expect(content().at(-1)).toMatch(/^Recorded verdict\n/);
    expect(content().at(-1)).not.toContain("Boss:");
  }
  expect((await row())?.story.release).toBe("onTime");
  expect(messages().at(-1)?.content).toMatchObject({ type: "attachment", attachmentId: "mock-picture" });
  expect(content().filter(text => text.startsWith("Recorded verdict"))).toHaveLength(3);
  const events = await t.query(api.cases.events, { viewToken: game.viewToken });
  expect(events.filter(e => "recorded" in e && e.recorded).map(e => e.kind))
    .toEqual(["choreIncomplete", "objectMissing", "accepted"]);
  expect(JSON.stringify(events)).not.toContain("mock-picture");
  expect(toy).not.toHaveBeenCalled();
  expect(proof).not.toHaveBeenCalled();
  expect(download).not.toHaveBeenCalled();
  expect(fetchSample).toHaveBeenCalledOnce();
  expect(await t.run(ctx => ctx.db.query("usage").withIndex("by_key", q => q.eq("key", "daily:groq")).first())).toBeNull();
  await begin();
  expect((await row())?._id).not.toBe(game._id);
  expect((await row())?.story.status).toBe("held");
  expect(await t.query(api.cases.get, { viewToken: game.viewToken })).toBeNull();
});

it("uses one prepared teddy and sends both Kevin lines, both tapes, membership and a win-back in order", async () => {
  const { begin, row, receive, advance, upload, messages, content, proof } = demoSetup();
  await begin();
  const game = (await row())!;
  for (const offset of [22_500, 45_000, 63_000, 76_500, 90_000]) {
    await advance(game.story.startAt + offset - Date.now());
  }
  expect((await row())?.story.status).toBe("joined");
  await receive("demo");
  expect((await row())?._id).toBe(game._id);
  await receive("3");
  await advance();
  expect((await row())?.story.release).toBe("wonBack");
  const lines = content().slice(1);
  expect(lines[0]).toContain("Watch tape 1");
  expect(lines[1]).toMatch(/^Kevin: /);
  expect(lines[2]).toMatch(/^Tape 2/);
  expect(lines[3]).toMatch(/^Kevin: /);
  expect(lines[4]).toMatch(/^Tape 3/);
  for (const prompt of lines.slice(5, 7)) {
    expect(prompt).toContain("joined");
    expect(prompt).toMatch(/win (them|him) back/i);
    expect(prompt).toContain("Reply 1, 2 or 3 for a recorded verdict");
    expect(prompt).toContain("1. desk.jpg\n2. desk final.jpg\n3. desk final FINAL.jpg");
  }
  expect(lines.at(-1)).toMatch(/^Recorded verdict/);
  for (const i of [0, 2, 4, 5, 7]) {
    expect(messages()[i + 1]?.content).toMatchObject({ type: "attachment", attachmentId: "mock-picture" });
    expect(lines[i]).toContain(site + "/case/" + game.viewToken);
  }
  expect(upload).toHaveBeenCalledOnce();
  expect(proof).not.toHaveBeenCalled();
});

it("uses a live photo in a demo without marking the result recorded", async () => {
  const { begin, receive, advance, proof, row, content } = demoSetup();
  await begin();
  await receive(photo);
  await advance();
  expect(proof).toHaveBeenCalledOnce();
  expect((await row())?.story.release).toBe("onTime");
  expect(content().at(-1)).not.toContain("Recorded verdict");
});

it("guards all three numbered choices outside a demo and cannot replace a live real case", async () => {
  const { start, receive, row, chats, proof, kinds, advance, toy } = demoSetup();
  await receive("/start");
  await receive(photo);
  await advance();
  for (const number of ["1", "2", "3"]) await receive(number);
  expect(await chats()).toMatchObject({ step: "name", toyName: "Mr. Buttons" });
  await receive("STOP!");
  await start("an hour");
  const real = (await row())!;
  for (const command of ["1", "2", "3.", "DEMO!"]) await receive(command);
  await advance();
  expect((await row())?._id).toBe(real._id);
  expect(real.demo).toBe(false);
  expect(await kinds()).toEqual(["opening", "tape1"]);
  expect(proof).not.toHaveBeenCalled();
  expect(toy).toHaveBeenCalledTimes(2);
});

it("cancels abandoned setup on DEMO and stops all reminders on a punctuated STOP", async () => {
  const { t, receive, begin, advance, chats, row, messages, kinds } = demoSetup();
  await receive("/start");
  await receive(photo);
  await advance();
  expect(await t.run(ctx => ctx.db.query("checkedToys").first())).toBeTruthy();
  await begin();
  expect(await t.run(ctx => ctx.db.query("checkedToys").first())).toBeNull();
  expect(await t.run(ctx => ctx.db.system.query("_storage").first())).toBeNull();
  expect((await row())?.demo).toBe(true);
  await advance(23_000);
  await receive(" /StOp  ! ");
  const count = messages().length;
  await advance(95_000);
  expect(messages()).toHaveLength(count);
  expect(await row()).toBeNull();
  expect(await chats()).toBeNull();
  expect(await kinds()).toEqual([]);
});

it("explains daily exhaustion differently during setup and a held case", async () => {
  const { toy, proof, receive, advance, content, row } = demoSetup();
  const { asleep } = await import("../convex/lib/lines");
  toy.mockResolvedValueOnce({ ok: false, message: asleep });
  await receive("/start");
  await receive(photo);
  await advance();
  expect(content().at(-1)).toBe("The gang is asleep. Try again tomorrow, or reply DEMO to play with Mr. Buttons.");
  await receive("DEMO");
  await advance();
  proof.mockResolvedValueOnce({ result: { kind: "failed" }, unavailable: true });
  await receive(photo);
  await advance();
  const reply = content().at(-1)!;
  expect(reply).toContain("No try used");
  expect(reply).toMatch(/tomorrow/i);
  expect(reply).toMatch(/win.*back.*join/i);
  expect(reply).not.toContain("Try a sample toy");
  expect((await row())?.story.tries).toBe(0);
});


it("keeps a slow teddy upload off the clock and never uploads again at a tape boundary", async () => {
  const { receive, advance, upload, row, content, send } = demoSetup();
  const queuedAt = Date.now();
  upload.mockImplementationOnce(async () => {
    vi.setSystemTime(Date.now() + 9000);
    return "slow-picture";
  });
  await receive("DEMO");
  expect(await row()).toBeNull();
  await advance();
  const game = (await row())!;
  expect(game.story.startAt).toBeGreaterThanOrEqual(queuedAt + 9000);
  expect(game.story.deadlineAt - game.story.startAt).toBe(90_000);
  await advance(game.story.startAt + 22_500 - Date.now());
  await advance(game.story.startAt + 45_000 - Date.now());
  expect(content().at(-1)).toMatch(/^Tape 2/);
  expect(send.mock.calls.at(-1)?.[1].content).toMatchObject({ attachmentId: "slow-picture" });
  expect(Date.now() - game.story.startAt).toBeLessThan(45_010);
  expect(upload).toHaveBeenCalledOnce();
});

it("orders delayed jobs by sequence, then waits for the preceding Photon send", async () => {
  const { t, begin, row, content, outbox, advance } = demoSetup();
  await begin();
  const game = (await row())!;
  vi.setSystemTime(game.story.startAt + 45_000);
  await t.mutation(internal.schedule.tick, {
    caseId: game._id, action: { type: "tape", tape: 2 }, startAt: game.story.startAt,
  });
  const events = await t.run(ctx => ctx.db.query("events").collect());
  const tape = events.find(e => e.kind === "tape2")!;
  const aside = events.find(e => e.kind === "aside")!;
  // Run the tape job before Kevin's earlier job gets a chance to dispatch.
  await t.mutation(internal.telegramDelivery.dispatch, { eventId: tape._id });
  expect(content()).toHaveLength(2);
  await t.mutation(internal.telegramDelivery.dispatch, { eventId: aside._id });
  expect(content().at(-1)).toMatch(/^Kevin: /);
  outbox.mockResolvedValue([{ idempotencyKey: "mock", status: "sending", attempts: 1,
    queuedAt: Date.now(), kind: "sendMessage" }]);
  await advance(550);
  expect(content()).toHaveLength(3);
  outbox.mockResolvedValue([{ idempotencyKey: "mock", status: "sent", attempts: 1,
    queuedAt: Date.now(), kind: "sendMessage", sentAt: Date.now() }]);
  await advance(550);
  expect(content()).toHaveLength(4);
  expect(content().at(-1)).toMatch(/^Tape 2/);
});

it("stops waiting after ten seconds for a stuck send and queues Kevin just once", async () => {
  const { begin, row, content, outbox, advance } = demoSetup();
  await begin();
  const game = (await row())!;
  outbox.mockResolvedValue([{ idempotencyKey: "mock", status: "pending", attempts: 1,
    queuedAt: Date.now(), kind: "sendMessage" }]);
  await advance(game.story.startAt + 22_500 + 9_990 - Date.now());
  expect(content()).toHaveLength(2);
  await advance(10);
  expect(content().at(-1)).toMatch(/^Kevin: /);
  await advance(1_000);
  expect(content()).toHaveLength(3);
});

it("overtakes a stuck event after ten seconds and drops it if its job wakes later", async () => {
  const { t, begin, row, content, advance, chats } = demoSetup();
  await begin();
  const game = (await row())!;
  vi.setSystemTime(game.story.startAt + 45_000);
  await t.mutation(internal.schedule.tick, {
    caseId: game._id, action: { type: "tape", tape: 2 }, startAt: game.story.startAt,
  });
  const events = await t.run(ctx => ctx.db.query("events").collect());
  const aside = events.find(e => e.kind === "aside")!;
  const tape = events.find(e => e.kind === "tape2")!;
  await t.run(ctx => ctx.scheduler.cancel(aside.delivery!));
  await advance(9_990);
  expect(content()).toHaveLength(2);
  await advance(10);
  expect(content().at(-1)).toMatch(/^Tape 2/);
  expect((await chats())?.lastSequence).toBe(tape.sequence);
  await t.mutation(internal.telegramDelivery.dispatch, { eventId: aside._id });
  await advance(1_000);
  expect(content()).toHaveLength(3);
  expect((await chats())?.lastSequence).toBe(tape.sequence);
  expect((await t.run(ctx => ctx.db.get(aside._id)))?.delivery).toBeUndefined();
});

it.each(["STOP", "3"])("never leaks a delayed aside after %s", async command => {
  const { begin, row, receive, outbox, advance, content } = demoSetup();
  await begin();
  const game = (await row())!;
  outbox.mockResolvedValue([{ idempotencyKey: "mock", status: "sending", attempts: 1,
    queuedAt: Date.now(), kind: "sendMessage" }]);
  await advance(game.story.startAt + 23_000 - Date.now());
  expect(content()).toHaveLength(2);
  await receive(command);
  outbox.mockResolvedValue([]);
  await advance(11_000);
  expect(content()).toHaveLength(3);
  if (command === "STOP") expect(await row()).toBeNull();
  else expect((await row())?.story.status).toBe("freed");
  expect(content().at(-1)).toMatch(command === "STOP" ? /deleted/ : /^Recorded verdict/);
});

it("cancels the pending introduction wait on STOP", async () => {
  const { receive, advance, row, chats, content, outbox } = demoSetup();
  outbox.mockResolvedValue([{ idempotencyKey: "mock", status: "pending", attempts: 0,
    queuedAt: Date.now(), kind: "sendMessage" }]);
  await receive("DEMO");
  await advance(500);
  expect((await chats())?.step).toBe("preparing");
  await receive("STOP");
  await advance(16_000);
  expect(await row()).toBeNull();
  expect(await chats()).toBeNull();
  expect(content()).toHaveLength(2);
  expect(content().at(-1)).toContain("deleted");
});

it("STOP invalidates the preparation and prevents a late upload from opening a case", async () => {
  const { t, receive, chats, advance, row, content } = demoSetup();
  await receive("DEMO");
  const chat = (await chats())!;
  expect(chat.step).toBe("preparing");
  await receive("Stop.");
  await t.mutation(internal.telegramDemo.start, { channelId: chat._id, picture: "late" });
  await advance(91_000);
  expect(await row()).toBeNull();
  expect(await chats()).toBeNull();
  expect(content()).toHaveLength(2);
  expect(content()[1]).toContain("deleted");
});

it("starts once with a link if picture preparation dies and ignores the late picture", async () => {
  const { t, receive, chats, advance, row, content } = demoSetup();
  await receive("DEMO");
  const chat = (await chats())!;
  await t.run(ctx => ctx.scheduler.cancel(chat.photoJob!));
  await advance(15_000);
  const game = (await row())!;
  expect(game.story.deadlineAt - game.story.startAt).toBe(90_000);
  await t.mutation(internal.telegramDemo.start, { channelId: chat._id, picture: "late" });
  await advance();
  expect((await row())?._id).toBe(game._id);
  expect(content()).toHaveLength(2);
  expect(content()[1]).toContain(site + "/case/" + game.viewToken);
});

it("deletes a demo and its Telegram link at 24 hours even if the toy joined", async () => {
  const { t, begin, advance, row, chats, kinds } = demoSetup();
  await begin();
  const game = (await row())!;
  await advance(90_000);
  expect((await row())?.story.status).toBe("joined");
  vi.setSystemTime(Math.floor(game._creationTime) + 86_400_000 - 1);
  await t.mutation(internal.schedule.deleteDemo, { caseId: game._id });
  expect(await row()).toBeTruthy();
  vi.setSystemTime(Date.now() + 1);
  await t.mutation(internal.schedule.deleteDemo, { caseId: game._id });
  expect(await row()).toBeNull();
  expect(await chats()).toBeNull();
  expect(await kinds()).toEqual([]);
});

it("accepts HONOUR with mixed case and punctuation in a demo and labels no honour outcome recorded", async () => {
  const { begin, advance, receive, row, content } = demoSetup();
  await begin();
  for (const text of ["1", "2", " /hOnOuR ?! "]) {
    await receive(text);
    await advance();
  }
  expect((await row())?.story.status).toBe("freed");
  expect(content().at(-1)).not.toContain("Recorded verdict");
});

it("completes turns even on a failed outbox write and failed error reply", async () => {
  const { receive, complete, send } = setup();
  send.mockRejectedValue(new Error("unavailable"));
  await expect(receive("/start")).rejects.toThrow("unavailable");
  expect(complete).toHaveBeenCalledOnce();
});
