import { expect, it } from "vitest";
import { parseDeadline, parseZone } from "../convex/lib/telegramTime";

const noon = Date.UTC(2026, 11, 31, 12);
const after = (minutes: number) => ({ kind: "ok", durationMs: minutes * 60_000 });

it("asks for a zone only for a valid local clock or calendar deadline", () => {
  expect(parseDeadline("1 hour", noon)).toEqual(after(60));
  expect(parseDeadline("  In   15 MINutes ", noon)).toEqual(after(15));
  expect(parseDeadline("168h", noon)).toEqual(after(7 * 24 * 60));
  for (const input of ["tonight", "tomorrow", "23:30", "9 pm", "tomorrow at 7:30 AM"]) {
    expect(parseDeadline(input, noon)).toEqual({ kind: "zone" });
  }
  for (const input of ["14m", "169 hours", "0 minutes", "25:00", "12:60", "0 am", "13 pm", "2", "later"]) {
    expect(parseDeadline(input, noon).kind).toBe("error");
  }
});

it("accepts named zones and unambiguous fixed offsets with explicit IST handling", () => {
  for (const input of ["IST", "India", "IST India", "+05:30", "+0530", "utc+5:30", "Asia/Kolkata"]) {
    const zone = parseZone(input);
    expect(zone).toBeDefined();
    expect(parseDeadline("7:30 pm", noon, zone)).toEqual(after(120));
  }
  expect(parseDeadline("11:15", noon, "UTC-03:30")).toEqual(after(165));
  expect(parseDeadline("19:45", noon, "+05:45")).toEqual(after(120));
  for (const input of ["", "CST", "not/a_zone", "+14:01", "-13:00", "+01:60", "11:45"]) {
    expect(parseZone(input)).toBeUndefined();
  }
});

it("uses local end of day like the website across year boundaries", () => {
  expect(parseDeadline("tonight", noon, "IST")).toEqual(after(390));
  expect(parseDeadline("tomorrow", noon, "IST")).toEqual(after(1830));
  expect(parseDeadline("tonight", noon, "+14:00")).toEqual(after(1320));
  expect(parseDeadline("tonight", Date.UTC(2026, 0, 1, 23, 45), "UTC")).toEqual(after(15));
  expect(parseDeadline("tonight", Date.UTC(2026, 0, 1, 23, 45, 0, 1), "UTC").kind).toBe("error");
});

it("uses the next occurrence for bare clock times and honors explicit days", () => {
  expect(parseDeadline("12:00 AM", noon, "UTC")).toEqual(after(720));
  expect(parseDeadline("12 pm", noon - 3_600_000, "UTC")).toEqual(after(60));
  expect(parseDeadline("11:30", noon, "UTC")).toEqual(after(1410));
  expect(parseDeadline("today 11:30", noon, "UTC").kind).toBe("error");
  expect(parseDeadline("tomorrow at 3:15 PM", noon, "UTC")).toEqual(after(1635));
  expect(parseDeadline("12:10", noon, "UTC").kind).toBe("error");
});

it("uses target-date offsets and declines skipped or repeated wall times", () => {
  const spring = Date.UTC(2026, 2, 8, 5);
  const autumn = Date.UTC(2026, 10, 1, 4);
  const zone = "America/New_York";
  expect(parseDeadline("tonight", spring, zone)).toEqual(after(23 * 60));
  expect(parseDeadline("tonight", autumn, zone)).toEqual(after(25 * 60));
  expect(parseDeadline("2:30 am", spring, zone).kind).toBe("error");
  expect(parseDeadline("01:30", autumn, zone).kind).toBe("error");
  expect(parseDeadline("3:30 am", spring, zone)).toEqual(after(150));
  expect(parseDeadline("in 2 hours", autumn, zone)).toEqual(after(120));
});

it.each([
  ["1 hour.", 60], ["an hour", 60], ["half an hour", 30], ["2 days", 2880],
] as const)("parses the relative deadline '%s' without a zone", (input, minutes) => {
  expect(parseDeadline(input, noon)).toEqual(after(minutes));
});

it.each([
  ["8 pm.", 150], ["by 6pm", 30],
] as const)("asks for a zone and resolves '%s' in the player's local time", (input, minutes) => {
  expect(parseDeadline(input, noon)).toEqual({ kind: "zone" });
  expect(parseDeadline(input, noon, "+05:30")).toEqual(after(minutes));
});

it("keeps duration bounds and rejects stray text in conversational deadlines", () => {
  expect(parseDeadline("in 7 days.", noon)).toEqual(after(7 * 1440));
  for (const input of ["8 days", "0 days", "by 5:31pm", "1.5 days", "by 6pm please", "half an hour later"]) {
    expect(parseDeadline(input, noon, "IST").kind).toBe("error");
  }
});
