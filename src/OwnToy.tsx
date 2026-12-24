import { useEffect, useRef, useState } from "react";
import { useAction } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { api } from "../convex/_generated/api";
import { Logo } from "./Art";
import { MouthMarker } from "./MouthMarker";
import { MouthPreview } from "./MouthPreview";
import type { Mouth } from "./components/tapeScene";
import { useCaseClock } from "./useCaseClock";
import { durationForChoice, encodePhoto, positionMouth, timeChoices, toyPrivacy, type TimeChoice } from "./upload";
import { messageFor } from "./site";
import "./OwnToy.css";

type CheckedToy = { photo: string; ticket: string; mouth: Mouth; mouthFallback: boolean; suggestedName: string };

export function OwnToy({ connected, starting, start }: {
  connected: boolean; starting: boolean; start: (request: FunctionArgs<typeof api.cases.create>) => Promise<string>;
}) {
  const check = useAction(api.vision.checkToy);
  const picker = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [toy, setToy] = useState<CheckedToy>();
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [choice, setChoice] = useState<TimeChoice>(timeChoices[0]);
  const now = useCaseClock(connected && !!toy);
  const photo = toy?.photo;

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    return () => { if (photo) URL.revokeObjectURL(photo); };
  }, [photo]);

  async function upload(file: File) {
    if (checking || !connected) return;
    setChecking(true);
    setError("");
    try {
      const jpeg = await encodePhoto(file);
      const result = await check({ jpeg }).catch(cause => ({ ok: false as const, message: messageFor(cause, true) }));
      if (!result.ok) {
        setError(result.message);
        return;
      }
      const photo = URL.createObjectURL(new Blob([jpeg], { type: "image/jpeg" }));
      setToy({ ...result, photo });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn’t open that photo.");
    } finally {
      setChecking(false);
    }
  }

  async function submit(form: HTMLFormElement) {
    const durationMs = durationForChoice(choice, now);
    if (!toy || !connected || starting || !durationMs) return;
    const data = new FormData(form);
    const toyName = String(data.get("toyName")).trim();
    const chore = String(data.get("chore")).trim();
    if (![toyName, chore].every(text => /[\p{L}\p{N}]/u.test(text))) {
      setError("Give the toy a name and tell us the chore.");
      return;
    }
    setError("");
    setError(await start({
      toy: { ticket: toy.ticket, mouth: toy.mouth }, toyName, chore, demo: choice === timeChoices[0], durationMs,
    }));
  }

  return <>
    <header className="site-head">
      <Logo />
      <a className="text-action" href="/">Sample toys</a>
    </header>
    {!toy ? <main className="wrap toy-picker">
      <div className="toy-invite">
        <h1 className="big" ref={heading} tabIndex={-1}>Who are we taking?</h1>
        <p>Pick a photo with a clear view of the face. Kevin needs to know where to put the biscuits.</p>
      </div>
      <div className="toy-submit">
        <p id="toy-privacy">{toyPrivacy}</p>
        <input ref={picker} type="file" accept="image/*" hidden aria-label="Toy photo" onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void upload(file);
        }} />
        <button className="action" aria-describedby="toy-privacy" disabled={!connected || checking}
          onClick={() => picker.current?.click()}>Choose toy photo</button>
        {checking && <p role="status">The Boss is finding his glasses.</p>}
        {error && <p className="notice" role="alert">{error}</p>}
      </div>
    </main> : <main className="wrap toy-setup">
      <h1 className="big" ref={heading} tabIndex={-1}>Put it in writing.</h1>
      <form onSubmit={e => { e.preventDefault(); void submit(e.currentTarget); }}>
        <section className="toy-editor">
          <h2>Where’s the mouth?</h2>
          <p>{toy.mouthFallback
            ? <strong role="status">We couldn't find the mouth. Tap it.</strong>
            : "Put the yellow line on the mouth."}<br />Drag, tap or use the arrow keys.</p>
          <MouthMarker photo={toy.photo} mouth={toy.mouth}
            change={mouth => setToy({ ...toy, mouth, mouthFallback: false })} />
          <div className="mouth-controls">
            <div>
              <label htmlFor="mouth-width">Mouth width</label>
              <input id="mouth-width" type="range" min="0.01" max="0.4" step="0.001" value={toy.mouth.width}
                aria-valuetext={(toy.mouth.width * 100).toFixed(1) + "%"}
                onChange={e => setToy({ ...toy, mouth: positionMouth({ ...toy.mouth, width: Number(e.target.value) }) })} />
              <button type="button" className="text-action" disabled={starting}
                onClick={() => { setToy(undefined); setError(""); setChoice(timeChoices[0]); }}>Choose another photo</button>
            </div>
            <MouthPreview photo={toy.photo} mouth={toy.mouth} />
          </div>
        </section>
        <div className="toy-details">
          <label htmlFor="toy-name">Toy name</label>
          <input id="toy-name" name="toyName" defaultValue={toy.suggestedName} required maxLength={48} />
          <label htmlFor="chore">Chore</label>
          <input id="chore" name="chore" defaultValue="Clean my desk" required maxLength={160} />
          <fieldset>
            <legend>How much time do you need?</legend>
            <div className="time-choices">{timeChoices.map(option =>
              <label key={option}>
                <input type="radio" name="time" checked={choice === option} disabled={!durationForChoice(option, now)}
                  onChange={() => setChoice(option)} />
                {option}
              </label>)}
            </div>
          </fieldset>
          {choice === timeChoices[0] && <p>When a tape ends, you can skip to the next one. After tape 3, “Let them join” skips to the deadline.</p>}
          {choice === "Tonight" || choice === "Tomorrow" ? <p>
            {durationForChoice(choice, now) ? "Due at the end of the day, at your local midnight." : "Too late for tonight. Pick another time."}
          </p> : null}
          {error && <p className="notice" role="alert">{error}</p>}
          <button className="action" disabled={!connected || starting || !durationForChoice(choice, now)}>
            {starting ? "Starting…" : "Start case"}
          </button>
        </div>
      </form>
    </main>}
  </>;
}
