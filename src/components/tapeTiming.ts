export type TapeWord = {
  text: string;
  start: number;
  end: number;
  beats: number;
};

export type TapeCue = { start: number; words: TapeWord[] };
export type Timeline = { duration: number; cues: TapeCue[] };

const sentenceEnd = /[.!?…]["'”’)]*$/u;
const breath = /[,;:—]["'”’)]*$/u;

// Keep short sentences whole. For longer ones, prefer a new phrase to
// stranding an article or the last word of the punchline on its own.
function needsBreak(line: string, tokens: string[], i: number) {
  const text = tokens[i]!;
  if (line.length + 1 + text.length > 34) return true;
  if (line.length < 17) return false;
  const next = tokens[i + 1];
  if (!next || sentenceEnd.test(text)) return false;
  if (sentenceEnd.test(next)) return line.length + text.length + next.length + 2 > 34;
  if (!/^(about|before|in|for|over|as|the|your|very|until|next|if|with|at)$/i.test(text)) return false;
  let size = line.length;
  for (let j = i; j < tokens.length; j++) {
    const word = tokens[j]!;
    size += 1 + word.length;
    if (size > 34) return true;
    if (sentenceEnd.test(word)) break;
  }
  return false;
}

// Milliseconds. Give unstressed words less time and leave a silent beat before
// each punchline. Caption breaks alone never add a pause.
export function timeScript(script: string): Timeline {
  const tokens = script.trim().split(/\s+/u).filter(Boolean);
  const cues: TapeCue[] = [];
  let clock = 200;
  let line = "";
  for (const [i, text] of tokens.entries()) {
    const letters = text.replace(/[^\p{L}\p{N}]/gu, "");
    const beats = Math.min(3, letters.match(/[aeiouy]+/gi)?.length ?? 1);
    const length = 155 + Math.min(8, letters.length) * 34 + (beats - 1) * 48;
    const pause = sentenceEnd.test(text) ? 360 : breath.test(text) ? 175 : 40;
    if (!line || needsBreak(line, tokens, i)) {
      cues.push({ start: clock, words: [] });
      line = "";
    }
    cues.at(-1)!.words.push({ text, start: clock, end: clock + length, beats });
    clock += length + pause;
    line = sentenceEnd.test(text) || (line.length >= 14 && breath.test(text)) ? "" : (line + " " + text).trim();
  }

  const duration = Math.min(10_000, Math.max(6_000, clock + 200));
  const scale = duration / (clock + 200);
  for (const cue of cues) {
    cue.start *= scale;
    for (const word of cue.words) {
      word.start *= scale;
      word.end *= scale;
    }
  }
  return { duration, cues };
}

// A seek, replay or skipped frame gives the same pose at the same time.
export function frameAt(timeline: Timeline, ms: number) {
  const { cues, duration } = timeline;
  let index = 0;
  while (index + 1 < cues.length && ms >= cues[index + 1]!.start) index++;
  const words = cues[index]?.words ?? [];
  const active = words.findIndex(word => ms >= word.start && ms < word.end);
  const word = words[active];
  let open = 0;
  if (word) {
    const phase = (ms - word.start) / (word.end - word.start);
    const beat = Math.abs(Math.sin(Math.PI * phase * word.beats));
    open = beat ** 0.65 * (word.text.length < 3 ? 0.72 : 1);
  }
  return { words, active, open, ended: ms >= duration };
}
