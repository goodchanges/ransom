import { expect, it } from "vitest";
import { lineFor } from "../convex/lib/lines";
import { telegramAsleep, telegramVerdict } from "../convex/lib/telegramLines";

const details = { toyName: "Pip", chore: "Clean my desk", proofObject: "spoon" } as const;

it("offers DEMO only before a case and keeps the shared failure event unchanged", () => {
  expect(telegramAsleep).toBe("The gang is asleep. Try again tomorrow, or reply DEMO to play with Mr. Buttons.");
  const event = lineFor("failed", details, 0, 0, { unavailable: true });
  const reply = telegramVerdict(event.text);
  expect(reply).toContain("No try used. Try again tomorrow.");
  expect(reply).toContain("win your toy back after they join the gang");
  expect(reply).not.toMatch(/DEMO|sample/);
  expect(event.text).toBe("The gang is asleep. Try a sample toy. No try used.");
});

it("keeps temporary failures, invalid photos, refusals and verdicts unchanged", () => {
  for (const event of [
    lineFor("failed", details, 0, 0, { unavailable: false }),
    lineFor("failed", details, 0, 0, { photoIssue: "format" }),
    lineFor("refused", details, 0),
    lineFor("objectMissing", details, 0),
    lineFor("wonBack", details, 0),
  ]) expect(telegramVerdict(event.text)).toBe(event.text);
});
