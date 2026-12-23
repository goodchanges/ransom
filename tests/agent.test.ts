import { readFileSync } from "node:fs";
import { convexTest } from "convex-test";
import { afterEach, expect, it, vi } from "vitest";
import { internal } from "../convex/_generated/api";
import { photon, TELEGRAM_BOT_USERNAME } from "../convex/photon";

const modules = import.meta.glob("../convex/**/*.ts");
const attachment = { type: "attachment", attachmentId: "fixture-photo" };
const caption = { type: "text", format: "plain", text: "fixture-caption" };
const captioned = {
  ...attachment,
  metadata: { caption: { format: "plain", text: "fixture-caption" } },
};
const jpeg = readFileSync("public/samples/toy-1.jpg");

function setup() {
  vi.useFakeTimers();
  vi.stubEnv("PHOTON_PROJECT_ID", "fixture-project");
  vi.stubEnv("PHOTON_API_KEY", crypto.randomUUID());
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const send = vi.spyOn(photon, "sendMessage").mockResolvedValue({ queued: true, idempotencyKey: "fixture" });
  const complete = vi.spyOn(photon, "completeTurn").mockResolvedValue(undefined);
  const fetch = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal("fetch", fetch);
  const t = convexTest(undefined, modules);
  const receive = (content: unknown, kind = "direct") => t.action(internal.agent.respond, {
    spaceId: "fixture-space", turnId: "fixture-turn", carried: [],
    messages: [{
      platform: "telegram", content, space: { kind }, id: "fixture-message",
      sentBy: { handle: "fixture-handle", metadata: { "fixture-private-key": "fixture-value" } },
    }],
  });
  return { t, receive, log, send, complete, fetch };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("echoes text, then sends a web link at 60 seconds without a turn", async () => {
  const { t, receive, send, complete, log } = setup();
  await receive({ type: "text", text: "fixture-ping" });
  expect(send.mock.calls[0]?.[1]).toMatchObject({
    turnId: "fixture-turn", content: { format: "plain", text: expect.stringContaining("Echo: fixture-ping") },
  });
  expect(JSON.stringify(send.mock.calls[0]?.[1].content)).toContain(`https://t.me/${TELEGRAM_BOT_USERNAME}?start=TEST123`);
  expect(complete).toHaveBeenCalledOnce();
  expect(log).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(59_999);
  expect(send).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  await t.finishInProgressScheduledFunctions();
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[1]?.[1]).not.toHaveProperty("turnId");
  expect(send.mock.calls[1]?.[1]).toMatchObject({
    spaceId: "fixture-space", content: { text: expect.stringContaining("https://buildbreak.sh") },
  });
});

it("echoes a supplied command verbatim, skips group chats and completes both turns", async () => {
  const { t, receive, send, complete } = setup();
  await receive({ type: "text", text: "/start TEST123" });
  await receive(caption, "group");
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(send).toHaveBeenCalledOnce();
  expect(send.mock.calls[0]?.[1].content).toMatchObject({ text: "This is a game. Echo: /start TEST123" });
  expect(complete).toHaveBeenCalledTimes(2);
});

it.each([
  ["photo", attachment],
  ["photo with metadata caption", captioned],
  ["synthetic grouped content", { type: "group", parts: [caption, attachment] }],
] as const)(
  "round-trips %s through storage after a not-ready response", async (_, content) => {
    const { t, receive, send, complete, log, fetch } = setup();
    const calls: number[] = [];
    fetch.mockImplementation(async () => {
      calls.push(Date.now());
      if (calls.length === 1) return Response.json({ code: "ATTACHMENT_NOT_READY" },
        { status: 409, headers: { "Retry-After": "7" } });
      return new Response(jpeg, { headers: { "Content-Type": "image/jpeg" } });
    });
    await receive(content);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(calls).toHaveLength(2);
    expect(calls[1]! - calls[0]!).toBe(7_000);
    expect(fetch.mock.calls[0]?.[0]).toBe("https://api.photon.codes/v1/projects/fixture-project/attachments/fixture-photo/content");
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0]?.[1].content).toMatchObject({
      text: expect.stringContaining(`Stored image/jpeg, ${jpeg.length} bytes`),
    });
    expect(complete).toHaveBeenCalledOnce();
    expect(log).not.toHaveBeenCalled();
    expect(await t.run(ctx => ctx.db.system.query("_storage").collect())).toEqual([]);
  },
);

it("bounds retries when Photon never has the file ready", async () => {
  const { t, receive, fetch, send } = setup();
  fetch.mockImplementation(async () => Response.json({ code: "ATTACHMENT_NOT_READY" }, { status: 409 }));
  await receive(attachment);
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(send.mock.calls[0]?.[1].content).toMatchObject({ text: expect.stringContaining("HTTP 409") });
});

it("rejects bytes that do not match the declared image type", async () => {
  const { t, receive, fetch, send } = setup();
  fetch.mockResolvedValue(new Response("fixture-invalid", { headers: { "Content-Type": "image/jpeg" } }));
  await receive(attachment);
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(send.mock.calls[0]?.[1].content).toMatchObject({ text: expect.stringContaining("JPEG or PNG") });
  expect(await t.run(ctx => ctx.db.system.query("_storage").collect())).toEqual([]);
});
