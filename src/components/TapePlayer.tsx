import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { drawTape, filmStock } from "./drawTape";
import type { Mouth, TapeNumber } from "./tapeScene";
import { sceneText, type Scene } from "../../convex/lib/lines";
import { frameAt, timeScene } from "./tapeTiming";
import { useSpeech } from "./useSpeech";
import { PaperProps } from "./PaperProps";
import "./TapePlayer.css";

export type TapeProps = {
  photo: string;
  mouth: Mouth;
  scene: Scene;
  tapeNumber: TapeNumber;
  videoUrl?: string;
  onEndedChange?: (ended: boolean) => void;
  /** Fraction of the photograph visible horizontally, before zoom. */
  frameWidth?: number;
};

const pad = (n: number) => String(n).padStart(2, "0");

// Record only an explicit choice. A browser blocking one tape's autoplay
// shouldn't mute the next tape. Keep the choice in memory if storage is denied.
const soundKey = "ransom.tapeSound";
let visitSound: boolean | undefined;

function initialSound() {
  if (visitSound !== undefined) return visitSound;
  try { return sessionStorage.getItem(soundKey) === "on"; }
  catch { return false; }
}

function rememberSound(enabled: boolean) {
  visitSound = enabled;
  try { sessionStorage.setItem(soundKey, enabled ? "on" : "off"); }
  catch { /* The in-memory choice still survives scene changes. */ }
}

function useMotionPreference() {
  const [query] = useState(() => matchMedia("(prefers-reduced-motion: reduce)"));
  const [steady, setSteady] = useState(query.matches);
  useEffect(() => {
    const update = () => setSteady(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [query]);
  return steady;
}

export function TapePlayer(props: TapeProps) {
  // A new recording starts at frame zero. Moving its marker
  // in the lab, on the other hand, updates even a paused frame in place.
  return <Recording key={JSON.stringify([props.photo, props.scene, props.tapeNumber, props.videoUrl])} {...props} />;
}

function Recording({ photo, mouth, scene, tapeNumber, videoUrl, frameWidth, onEndedChange }: TapeProps) {
  const screen = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const position = useRef(0);
  const [ms, setMs] = useState(0);
  const [stock, setStock] = useState<ReturnType<typeof filmStock>>();
  const [photoFailed, setPhotoFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [videoLength, setVideoLength] = useState(0);
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  const [sound, setSound] = useState(initialSound);
  const [date] = useState(() => new Date().toLocaleDateString("en-GB",
    { day: "2-digit", month: "short", year: "numeric" }).toUpperCase());
  const steady = useMotionPreference();
  // Recording is keyed by scene content. Re-rendering the parent with a new
  // array containing the same lines must not restart an active utterance.
  const [timeline] = useState(() => timeScene(scene));
  const { duration } = timeline;
  const { speaker, words, active, open, bump, cameraTime, ended } = frameAt(timeline, ms);
  const useVideo = Boolean(videoUrl && !steady && !videoFailed);
  const displayLength = useVideo && videoLength ? videoLength : duration;
  const displayTime = ms * (displayLength / duration);
  const playing = visible && !paused && !ended && (useVideo || !!stock);
  const { canSpeak, advance } = useSpeech(timeline, position, playing && !useVideo && sound);

  // A pause or an off-screen player is still holding the current tape.
  const notifyEnded = useEffectEvent(() => onEndedChange?.(ended));
  useEffect(() => { notifyEnded(); }, [ended]);

  useEffect(() => {
    const image = new Image();
    image.onload = () => setStock(filmStock(image, tapeNumber));
    image.onerror = () => setPhotoFailed(true);
    image.src = photo;
    return () => { image.onload = image.onerror = null; };
  }, [photo, tapeNumber]);

  useEffect(() => {
    let inView = false;
    const update = () => setVisible(inView && !document.hidden);
    const observer = new IntersectionObserver(entries => {
      inView = entries.at(-1)!.intersectionRatio >= 0.5;
      update();
    }, { threshold: 0.5 });
    observer.observe(screen.current!);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  useEffect(() => {
    if (!playing) return;
    const movie = video.current;
    let stopped = false;
    let last = performance.now();
    let frame: number;
    if (movie) {
      movie.play().catch(error => {
        if (stopped) return;
        if (!movie.muted && error?.name === "NotAllowedError") {
          movie.muted = true;
          setSound(false);
          return movie.play();
        }
        setVideoFailed(true);
      }).catch(() => { if (!stopped) setVideoFailed(true); });
    }
    function tick(now: number) {
      if (movie) {
        if (Number.isFinite(movie.duration) && movie.duration > 0) {
          const time = duration * movie.currentTime / movie.duration;
          if (time !== position.current) last = now;
          position.current = time;
        }
        if (now - last > 4000) setVideoFailed(true);
      } else {
        const dt = Math.max(0, now - last);
        position.current = Math.min(duration, advance.current?.(dt) ?? position.current + dt);
        last = now;
      }
      setMs(position.current);
      if (position.current < duration) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      movie?.pause();
    };
  }, [playing, duration, useVideo, advance]);

  const camera = steady ? 0 : cameraTime;
  const jolt = steady ? 0 : bump;
  const jaw = steady ? 0 : open;
  useLayoutEffect(() => {
    if (!visible || !canvas.current || !stock || useVideo) return;
    drawTape(canvas.current, stock, mouth, frameWidth, tapeNumber, camera, jaw, jolt);
  }, [visible, stock, useVideo, mouth, frameWidth, tapeNumber, camera, jaw, jolt]);

  function seek(next: number) {
    position.current = next;
    setMs(next);
    const movie = video.current;
    if (movie && Number.isFinite(movie.duration)) movie.currentTime = next / duration * movie.duration;
  }

  function togglePlay() {
    if (ended) seek(0);
    setPaused(ended ? false : !paused);
  }

  function toggleSound() {
    if (!sound && !useVideo) {
      seek(0);
      setPaused(false);
    }
    rememberSound(!sound);
    setSound(!sound);
  }

  return (
    <section className="tape" aria-label={`Tape ${tapeNumber}`}>
      <div className="screen" ref={screen}>
        {useVideo ? (
          <video ref={video} playsInline muted={!sound} src={videoUrl} poster={photo}
            onLoadedMetadata={event => {
              const seconds = event.currentTarget.duration;
              if (Number.isFinite(seconds)) setVideoLength(seconds * 1000);
              seek(position.current);
            }}
            onError={() => setVideoFailed(true)}
            onEnded={() => { position.current = duration; setMs(duration); }} />
        ) : photoFailed ? (
          <p role="alert">Couldn’t load the photo.</p>
        ) : (
          <canvas ref={canvas} width="1152" height="648" role="img" aria-label="Toy speaking to the camera" />
        )}
        {!useVideo && stock && <PaperProps tape={tapeNumber} />}
        <div className="viewfinder" aria-hidden="true">
          <span className="rec">REC</span>
          <span className="battery" />
          <span className="tape-date">{date}</span>
          <span className="timecode">00:00:{pad(Math.floor(displayTime / 1000))}:{pad(Math.floor(displayTime % 1000 * 0.025))}</span>
        </div>
        <div className="captions" data-speaker={speaker} aria-hidden="true">
          {speaker && speaker !== "Toy" && <b>{speaker.toUpperCase()}</b>}
          {words.map((word, i) => (
            <span key={i} className={i === active ? "spoken" : ""}>{i > 0 && " "}{word.text}</span>
          ))}
        </div>
        <span className="transcript">{sceneText(scene)}</span>
      </div>
      <div className="transport">
        <button type="button" onClick={togglePlay} aria-label={ended ? "Play again" : paused ? "Play" : "Pause"}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {ended ? <path fill="none" stroke="currentColor" strokeWidth="2.5" d="M4 5v6h6M4 11a8.3 8.3 0 1 1 2 7" />
              : <path d={paused ? "M6 3v18l15-9z" : "M5 4h5v16H5zM14 4h5v16h-5z"} />}
          </svg>
          {ended && "Play again"}
        </button>
        <input aria-label="Tape position" type="range" min="0" max={duration} value={Math.round(ms)}
          aria-valuetext={`${(displayTime / 1000).toFixed(1)} of ${(displayLength / 1000).toFixed(1)} seconds`}
          style={{ backgroundSize: `${100 * ms / duration}% 4px, 100% 4px` }}
          onChange={e => { setPaused(true); seek(Number(e.target.value)); }} />
        {(canSpeak || useVideo) && (
          <button type="button" onClick={toggleSound}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M2 9h4l6-5v16l-6-5H2z"/>
              <path fill="none" stroke="currentColor" strokeWidth="2"
                d={sound ? "M15 8q4 4 0 8M18 5q7 7 0 14" : "m16 9 6 6m0-6-6 6"} />
            </svg>
            {sound ? "Turn off sound" : "Turn on sound"}
          </button>
        )}
      </div>
    </section>
  );
}
