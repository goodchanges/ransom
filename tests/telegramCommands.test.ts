import { readFileSync } from "node:fs";
import { convexTest } from "convex-test";
import { afterEach, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { photon } from "../convex/photon";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.ts");
const jpeg = new Uint8Array(readFileSync("public/samples/toy-2.jpg")).buffer;
const spaceId = "private-chat";

async function setup(step?: "toy" | "name" | "chore" | "deadline" | "zone") {
  vi.useFakeTimers();
  vi.setSystemTime(Date.UTC(2026, 11, 24, 12));
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Unexpected network call")));
  const send = vi.spyOn(photon, "sendMessage").mockResolvedValue({ queued: true, idempotencyKey: "mock" });
  const complete = vi.spyOn(photon, "completeTurn").mockResolvedValue(undefined);
  const t = convexTest(schema, modules);
  const chat = () => t.run(ctx => ctx.db.query("channels").unique());
  let index = 0;
  const receive = async (text: string) => {
    const count = send.mock.calls.length;
    const turnId = "turn-" + ++index;
    await t.action(internal.agent.respond, {
      spaceId, turnId, carried: [],
      messages: [{ id: "message-" + index, platform: "telegram", space: { kind: "direct", id: spaceId },
        content: { type: "text", format: "plain", text } }],
    });
    expect(complete).toHaveBeenCalledTimes(index);
    if (send.mock.calls.length === count) return "";
    const reply = send.mock.calls.at(-1)?.[1].content;
    return reply?.type === "text" ? reply.text : "";
  };
  if (step) {
    await receive("/start");
    if (step !== "toy") {
      const ticket = await t.mutation(internal.cases.stageToy, { jpeg });
      const row = (await chat())!;
      await t.run(ctx => ctx.db.patch(row._id, {
        step, ticket, toyName: "Mr. Buttons", mouth: { x: 0.5, y: 0.4, width: 0.07 },
        ...(step === "deadline" || step === "zone" ? { chore: "Clean my desk" } : {}),
        ...(step === "zone" ? { localTime: "tonight" } : {}),
      }));
    }
  }
  return { t, receive, chat };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each(["toy", "name", "chore", "deadline", "zone"] as const)(
  "honours a mixed-case punctuated STOP during %s setup and deletes any staged toy", async step => {
    const { t, receive, chat } = await setup(step);
    const reply = await receive(step === "name" ? " / s T   o P !  " : "   sToP.  ");
    expect(await chat()).toBeNull();
    expect(reply).toMatch(/delet/i);
    expect(await t.run(ctx => ctx.db.query("checkedToys").first())).toBeNull();
    expect(await t.run(ctx => ctx.db.system.query("_storage").first())).toBeNull();
    expect(await t.run(ctx => ctx.db.query("cases").first())).toBeNull();
  },
);

it.each(["  YES. ", " oK! ", " YeAh ", "Yep.", "OKAY", "  sure!  ", " O  k . "])(
  "keeps the suggested name when the player says %s", async reply => {
    const { receive, chat } = await setup("name");
    const ticket = (await chat())!.ticket;
    expect(await receive(reply)).toMatch(/chore/i);
    expect(await chat()).toMatchObject({ step: "chore", toyName: "Mr. Buttons", ticket });
  },
);

it("asks for a replacement after no and accepts a real name on the next turn", async () => {
  const { receive, chat } = await setup("name");
  const ticket = (await chat())!.ticket;
  expect(await receive("  No. ")).toMatch(/name/i);
  expect(await chat()).toMatchObject({ step: "name", ticket });
  await receive("Sergeant Pip");
  expect(await chat()).toMatchObject({ step: "chore", toyName: "Sergeant Pip", ticket });
});

it("keeps replies with extra instructions at the name prompt", async () => {
  const { receive, chat } = await setup("name");
  const before = await chat();
  expect(await receive("YES then Clean my desk")).toMatch(/name/i);
  expect(await chat()).toMatchObject({ step: "name", toyName: before!.toyName, ticket: before!.ticket });
});

it.each(["Yesenia", "Okapi", "Noelle", "Stopwatch", "Mr. Pip Jr."])(
  "does not treat %s as a command or remove name punctuation", async name => {
    const { receive, chat } = await setup("name");
    await receive(name);
    expect(await chat()).toMatchObject({ step: "chore", toyName: name });
  },
);

it("recognises HELP and STATUS without taking a name, then NEW clears setup", async () => {
  const { t, receive, chat } = await setup("name");
  const ticket = (await chat())!.ticket;
  expect(await receive("   hELp?   ")).toMatch(/STOP/i);
  expect(await receive(" /St a  tuS. ")).toContain("Mr. Buttons");
  expect(await chat()).toMatchObject({ step: "name", ticket });
  await receive(" nEw! ");
  expect(await chat()).toMatchObject({ step: "toy" });
  expect((await chat())?.ticket).toBeUndefined();
  expect(await t.run(ctx => ctx.db.query("checkedToys").first())).toBeNull();
});

it("preserves the start code when recognising the command and consumes it once", async () => {
  const { t, receive, chat } = await setup();
  const link = new URL(await t.mutation(api.agent.startLink, {}));
  const code = link.searchParams.get("start")!;
  const start = "  /sTaRt    " + code + ".   ";
  expect(await receive(start)).toMatch(/game/i);
  const first = await chat();
  expect(first?.step).toBe("toy");
  expect(await t.run(ctx => ctx.db.query("telegramStarts").first())).toBeNull();
  await receive(start);
  expect((await chat())?._id).toBe(first?._id);
});
