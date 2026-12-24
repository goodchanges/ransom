import { durationForCase } from "./story";

export const deadlinePrompt = "When is it due? Say 1 hour, tonight, tomorrow, or a time like 19:30 or 8 pm. Tonight and tomorrow end at local midnight.";
export const zonePrompt = "Which time zone? Send a city zone like Asia/Kolkata, or a UTC offset like +05:30. IST means India here.";

type Deadline = { kind: "ok"; durationMs: number } | { kind: "zone" } | { kind: "error"; message: string };
const minute = 60_000;
const day = 1_440 * minute;
const invalid = (message: string): Deadline => ({ kind: "error", message });

function duration(ms: number): Deadline {
  try {
    return { kind: "ok", durationMs: durationForCase(false, ms) };
  } catch {
    return invalid("Give us between 15 minutes and 7 days. Kevin has plans.");
  }
}

// Canonical fixed offsets are signed HH:MM. Keep named zones intact so
// the target date, not today's offset, determines daylight saving time.
export function parseZone(value: string): string | undefined {
  const zone = value.trim();
  if (/^(?:utc|gmt|z)$/i.test(zone)) return "+00:00";
  if (/^(?:ist|india|ist india|asia\/kolkata|asia\/calcutta)$/i.test(zone)) return "+05:30";
  const parts = /^(?:utc|gmt)?\s*([+-])(\d{1,2})(?::?(\d{2}))?$/i.exec(zone);
  if (parts) {
    const [, sign, hour, minutes = "00"] = parts;
    const total = Number(hour) * 60 + Number(minutes);
    if (Number(minutes) > 59 || total > (sign === "-" ? 12 : 14) * 60) return;
    return sign + hour!.padStart(2, "0") + ":" + minutes;
  }
  if (zone.length > 80 || !zone.includes("/")) return;
  try {
    return new Intl.DateTimeFormat("en", { timeZone: zone }).resolvedOptions().timeZone;
  } catch {
    return;
  }
}

function offsetFor(zone: string) {
  if (/^[+-]/.test(zone)) {
    const minutes = Number(zone.slice(1, 3)) * 60 + Number(zone.slice(4));
    return () => (zone[0] === "-" ? -minutes : minutes) * minute;
  }
  const clock = new Intl.DateTimeFormat("en-US", {
    timeZone: zone, year: "numeric", month: "numeric", day: "numeric",
    hour: "numeric", minute: "numeric", hourCycle: "h23",
  });
  return (at: number) => {
    const p = Object.fromEntries(clock.formatToParts(at).map(part => [part.type, Number(part.value)]));
    return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!) - Math.floor(at / minute) * minute;
  };
}

export function parseDeadline(value: string, now: number, zone?: string): Deadline {
  const text = value.trim().toLowerCase().replace(/\s+/g, " ").replace(/\.$/, "");
  if (/^(?:in )?an hour$/.test(text)) return duration(60 * minute);
  if (/^(?:in )?half an hour$/.test(text)) return duration(30 * minute);
  const relative = /^(?:in )?(\d{1,5})\s*(days?|h|hr|hrs|hours?|m|mins?|minutes?)$/.exec(text);
  if (relative) {
    const unit = relative[2]![0];
    return duration(Number(relative[1]) * (unit === "d" ? day : unit === "h" ? 60 * minute : minute));
  }

  const midnight = text === "tonight" || text === "tomorrow";
  const time = /^(?:(today|tonight|tomorrow) )?(?:(?:at|by) )?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/.exec(text);
  let days = text === "tomorrow" ? 2 : 1;
  let minutes = 0;
  if (!midnight) {
    if (!time || (!time[3] && !time[4])) return invalid("Kevin needs a clearer time.");
    const hour = Number(time[2]);
    const mins = Number(time[3] ?? 0);
    if (mins > 59 || (time[4] ? hour < 1 || hour > 12 : hour > 23)) return invalid("Kevin needs a clearer time.");
    minutes = (time[4] ? hour % 12 + (time[4] === "pm" ? 12 : 0) : hour) * 60 + mins;
    days = time[1] === "tomorrow" ? 1 : 0;
  }

  const parsed = zone && parseZone(zone);
  if (!parsed) return { kind: "zone" };
  const offset = offsetFor(parsed);
  const localNow = now + offset(now);
  let localTarget = (Math.floor(localNow / day) + days) * day + minutes * minute;
  if (!midnight && !time?.[1] && localTarget <= localNow) localTarget += day;

  // Check both sides of a clock change. A spring gap has no matching instant,
  // and a repeated autumn hour has two. Never silently choose between them.
  const offsets = new Set([offset(localTarget - day), offset(localTarget), offset(localTarget + day)]);
  const times = [...offsets].map(delta => localTarget - delta).filter(at => at + offset(at) === localTarget);
  if (!times.length) return invalid("The clocks skip that time. Send another time or a duration like 1 hour.");
  if (times.length > 1) return invalid("The clocks repeat that time. Send a duration like 1 hour instead.");
  return duration(times[0]! - now);
}
