import { useEffect, useRef, useState } from "react";
import { speechCue, type Timeline } from "./tapeTiming";

type Voice = Pick<SpeechSynthesisVoice, "lang" | "default"> & { localService?: boolean };
export function castVoices<T extends Voice>(voices: readonly T[]) {
  const english = voices.filter(v => /^en(?:[-_]|$)/i.test(v.lang));
  const boss = english.find(v => v.default) ?? english[0];
  if (!boss) return;
  const others = english.filter(v => v !== boss);
  const toy = others.filter(v => v.localService).at(-1) ?? others.at(-1) ?? boss;
  const remaining = others.filter(v => v !== toy);
  const kevin = remaining.find(v => v.localService) ?? remaining[0] ?? boss;
  return { Toy: toy, Kevin: kevin, Boss: boss };
}

const delivery = {
  Toy: { pitch: 1.55, rate: 1.86 },
  Kevin: { pitch: 1, rate: 1.25 },
  Boss: { pitch: 0.7, rate: 0.94 },
};

export function useSpeech(timeline: Timeline, position: { current: number }, enabled: boolean) {
  const [cast, setCast] = useState<ReturnType<typeof castVoices<SpeechSynthesisVoice>>>();
  const [failed, setFailed] = useState(false);
  const advance = useRef<((dt: number) => number) | null>(null);
  useEffect(() => {
    if (cast || failed) return;
    try {
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
        setFailed(true);
        return;
      }
      const synth = window.speechSynthesis;
      const voices = () => {
        try { setCast(castVoices(synth.getVoices())); }
        catch { setFailed(true); }
      };
      voices();
      synth.addEventListener("voiceschanged", voices);
      return () => synth.removeEventListener("voiceschanged", voices);
    } catch {
      setFailed(true);
    }
  }, [cast, failed]);

  useEffect(() => {
    if (failed || !enabled) return;
    if (!cast) {
      // A remembered choice can precede the async voiceschanged event.
      // Wait at frame zero, then fall back to silent playback if it never comes.
      advance.current = () => position.current;
      const timeout = window.setTimeout(() => setFailed(true), 1200);
      return () => {
        clearTimeout(timeout);
        advance.current = null;
      };
    }
    const { lines, duration } = timeline;
    let index = lines.findIndex(line => line.end > position.current);
    let voice: SpeechSynthesisUtterance | undefined;
    let timeout: number;
    let stopAt = duration;
    let latency = 0;
    let waitForWord = 0;
    let loading = position.current === 0;

    function speak(line: Timeline["lines"][number]) {
      // A seek or a return from off screen resumes at the current word.
      const first = line.words.find(word => word.end > position.current)!;
      const utterance = new SpeechSynthesisUtterance(line.text.slice(first.offset));
      voice = utterance;
      utterance.voice = cast![line.speaker];
      utterance.lang = utterance.voice.lang;
      Object.assign(utterance, delivery[line.speaker]);
      const requested = performance.now();
      const fail = () => setFailed(true);
      timeout = window.setTimeout(fail, 2500);
      stopAt = loading ? 0 : Math.max(position.current, line.start - 1);

      let started = false;
      utterance.onstart = () => {
        started = true;
        clearTimeout(timeout);
        timeout = window.setTimeout(fail, line.end - line.start + 3500);
        latency = Math.min(100, performance.now() - requested);
        // Some engines announce the utterance a fraction of a second
        // before its first word. Give the real boundary a chance to lead.
        loading = false;
        waitForWord = 180;
        stopAt = line.end;
      };
      // A native voice can pause much longer than the estimated punctuation
      // gap. Wait with the mouth closed until it actually reaches the word.
      utterance.onboundary = event => {
        if (!started || event.name !== "word") return;
        const cue = speechCue(timeline, index, first.offset + event.charIndex, position.current);
        if (!cue) return;
        waitForWord = 0;
        position.current = cue.start;
        stopAt = cue.stopAt;
      };
      utterance.onend = () => {
        clearTimeout(timeout);
        // Some engines report a blocked utterance as ended without playing it.
        if (!started) return fail();
        position.current = Math.max(line.end, position.current);
        loading = false;
        index++;
        waitForWord = 0;
        voice = undefined;
      };
      utterance.onerror = fail;
      speechSynthesis.speak(utterance);
    }

    // Count the native engine's trailing silence and measured startup delay
    // toward the gap. Never show a new speaker until their voice starts.
    advance.current = dt => {
      const line = lines[index];
      if (waitForWord > 0) {
        waitForWord -= dt;
        // Voices without word events follow the estimated line timing.
        if (waitForWord <= 0 && line) return Math.max(position.current, line.start);
        return position.current;
      }
      const next = position.current + dt;
      if (!voice && line && (loading || next + latency >= line.start)) {
        try { speak(line); } catch { setFailed(true); }
      }
      return voice ? Math.min(next, stopAt) : next;
    };
    return () => {
      advance.current = null;
      clearTimeout(timeout);
      if (voice) {
        voice.onstart = voice.onerror = voice.onboundary = voice.onend = null;
        speechSynthesis.cancel();
      }
    };
  }, [cast, failed, enabled, position, timeline]);
  return { canSpeak: !!cast && !failed, advance };
}
