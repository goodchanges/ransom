import type { Scene } from "../../convex/lib/lines";

type TapeWord = {
  text: string;
  offset: number;
  start: number;
  end: number;
  beats: number;
};

type TimedLine = Scene[number] & {
  start: number;
  end: number;
  words: TapeWord[];
  captions: TapeWord[][];
};
export type Timeline = { duration: number; lines: TimedLine[] };

const sentenceEnd = /[.!?…]["'”’)]*$/u;

// Keep short lines together, breaking longer ones at a sentence boundary
// where possible. A caption break doesn't add silence to a spoken line.
function captionsFor(words: TapeWord[], limit: number) {
  const captions: TapeWord[][] = [];
  for (let start = 0; start < words.length;) {
    let end = start + 1;
    let sentence = start;
    for (; end < words.length; end++) {
      if (sentenceEnd.test(words[end - 1]!.text)) sentence = end;
      const next = words[end]!;
      if (next.offset + next.text.length - words[start]!.offset > limit) {
        if (sentence > start) end = sentence;
        break;
      }
    }
    captions.push(words.slice(start, end));
    start = end;
  }
  return captions;
}

// The gaps are fixed in milliseconds. Only the stare grows for short tapes.
// Compress unusually long lab edits, never stretch the actors' words.
export function timeScene(scene: Scene): Timeline {
  const lines = scene.map(({ speaker, text }) => {
    let clock = 0;
    const words = Array.from(text.matchAll(/\S+/gu), match => {
      const word = match[0];
      const letters = word.replace(/[^\p{L}\p{N}]/gu, "");
      const beats = Math.min(3, letters.match(/[aeiouy]+/gi)?.length ?? 1);
      const start = clock;
      const end = start + 145 + Math.min(8, letters.length) * 32 + (beats - 1) * 42;
      clock = end + (sentenceEnd.test(word) ? 265 : /[,;:—]$/u.test(word) ? 145 : 35);
      return { text: word, offset: match.index, start, end, beats };
    });
    return { speaker, text, words, captions: captionsFor(words, speaker === "Toy" ? 35 : 26),
      start: 0, end: words.at(-1)?.end ?? 0 };
  });
  const speech = lines.reduce((sum, line) => sum + line.end, 0);
  const fixed = 250 * (lines.length - 1) + 1000;
  const stare = Math.max(900, 5000 - fixed - speech);
  const scale = Math.min(1, (10000 - fixed - stare) / Math.max(1, speech));
  let clock = 0;
  let spoken = 0;
  for (const line of lines) {
    line.start = clock + (line === lines.at(-1) ? stare : 250);
    const scaled = (t: number) => line.start + Math.round((spoken + t) * scale) - Math.round(spoken * scale);
    for (const word of line.words) {
      word.start = scaled(word.start);
      word.end = scaled(word.end);
    }
    const length = line.end;
    line.end = scaled(length);
    spoken += length;
    clock = line.end;
  }
  return { lines, duration: clock + 1000 };
}

// Native boundaries use character offsets. Hold on closed lips between
// words, then let the last word run into the silence, never the next actor.
export function speechCue(tape: Timeline, index: number, offset: number, ms: number) {
  const words = tape.lines[index]?.words;
  const word = words?.find(w => offset >= w.offset && offset < w.offset + w.text.length);
  if (!word || !words || ms >= word.end) return;
  const stopAt = word === words.at(-1) ? (tape.lines[index + 1]?.start ?? tape.duration) - 1 : word.end;
  return { start: Math.max(word.start, ms), stopAt };
}

// The viewfinder clock keeps ticking, but the camera freezes during the
// stare and the final hold. Seeking and replaying give the same pose.
export function frameAt({ lines, duration }: Timeline, time: number) {
  const ms = Math.max(0, time);
  const line = lines.filter(l => l.start <= ms).at(-1);
  const words = line?.captions.filter(c => c[0]!.start <= ms).at(-1) ?? [];
  const active = words.findIndex(w => ms >= w.start && ms < w.end);
  const word = words[active];
  let open = 0;
  if (word && line?.speaker === "Toy") {
    const phase = (ms - word.start) / (word.end - word.start);
    const beat = Math.abs(Math.sin(Math.PI * phase * word.beats));
    open = beat ** 0.65 * (word.text.length < 3 ? 0.72 : 1);
  }
  const since = line ? ms - line.start : 0;
  const bump = line?.speaker === "Kevin" && since < 220 && ms < line.end
    ? Math.sin(Math.PI * since / 220) : 0;
  const last = lines.at(-1)!;
  const stareAt = lines.at(-2)?.end ?? 0;
  const cameraTime = Math.min(ms, stareAt) + Math.max(0, Math.min(ms, last.end) - last.start);
  return { speaker: line?.speaker, words, active, open, bump, cameraTime, ended: ms >= duration };
}
