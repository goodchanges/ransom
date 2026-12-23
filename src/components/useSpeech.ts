import { useEffect, useRef, useState } from "react";
import type { Timeline } from "./tapeTiming";

type WordMark = { at: number; start: number; end: number };

export function englishVoice<T extends Pick<SpeechSynthesisVoice, "lang" | "default">>(voices: readonly T[]) {
  const english = voices.filter(v => /^en(?:[-_]|$)/i.test(v.lang));
  return english.find(v => v.default) ?? english[0];
}

export function useSpeech(
  timeline: Timeline, position: { current: number }, enabled: boolean,
  setSpeaking: (speaking: boolean) => void,
) {
  const waiting = useRef(false);
  const [mark, setMark] = useState<WordMark>();
  const [speaker, setSpeaker] = useState<SpeechSynthesisVoice>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    try {
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
      const synth = window.speechSynthesis;
      const voices = () => {
        try { setSpeaker(englishVoice(synth.getVoices())); }
        catch { setFailed(true); }
      };
      voices();
      synth.addEventListener("voiceschanged", voices);
      return () => synth.removeEventListener("voiceschanged", voices);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    setMark(undefined);
    if (!speaker || failed || !enabled) return;
    const words = timeline.cues.flatMap(c => c.words).filter(w => w.end > position.current);
    if (!words.length) return;
    let timeout: number | undefined;
    try {
      const voice = new SpeechSynthesisUtterance(words.map(w => w.text).join(" "));
      voice.voice = speaker;
      voice.lang = speaker.lang;
      voice.pitch = 1.55;
      voice.rate = 1.23;
      waiting.current = true;
      timeout = window.setTimeout(() => setFailed(true), 2000);
      voice.onstart = () => {
        clearTimeout(timeout);
        waiting.current = false;
        setSpeaking(true);
      };

      // Some voices supply word boundaries. Anchor each beat to the real
      // word, keeping its jaw shut if the voice pauses before the next one.
      voice.onboundary = event => {
        if (event.name !== "word") return;
        let offset = 0;
        for (const { text, start, end } of words) {
          if (event.charIndex < offset + text.length) {
            setMark({ at: position.current, start, end });
            break;
          }
          offset += text.length + 1;
        }
      };
      voice.onend = () => {
        setSpeaking(false);
        setMark({ at: position.current, start: timeline.duration, end: timeline.duration });
      };
      voice.onerror = () => setFailed(true);
      speechSynthesis.speak(voice);
      return () => {
        clearTimeout(timeout);
        waiting.current = false;
        setSpeaking(false);
        voice.onstart = voice.onerror = voice.onboundary = voice.onend = null;
        speechSynthesis.cancel();
      };
    } catch {
      clearTimeout(timeout);
      waiting.current = false;
      setFailed(true);
    }
  }, [speaker, failed, enabled, position, timeline, setSpeaking]);
  return { canSpeak: !!speaker && !failed, waiting, mark };
}
