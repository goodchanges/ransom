import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { encodePhoto, proofPrivacy } from "./upload";
import { lostGlasses } from "../convex/lib/lines";
import { loyaltyAt } from "../convex/lib/story";
import { deskChoices as proofs, supportsSampleProof, verdictLine } from "./samples";
import { TELEGRAM_BOT_USERNAME } from "../convex/lib/telegramLines";
import { Logo } from "./Art";
import { TapePlayer } from "./components/TapePlayer";
import { Freed, Membership } from "./Endings";
import { Notice } from "./Notice";
import { credentials, forget, isTape, messageFor, nextTape, proofFeedback, tapeNumber, timeLeft,
  type CaseData, type CaseEvent, type Credentials, type TapeEvent } from "./site";
import { useCaseClock } from "./useCaseClock";
import "./case.css";

function Timer({ data, connected }: { data: CaseData; connected: boolean }) {
  const now = useCaseClock(connected);
  const loyalty = now === undefined ? undefined : Math.round(loyaltyAt(data, now));
  const stamps = Math.ceil((loyalty ?? 0) / 10);
  const remaining = now === undefined ? "–:––" : timeLeft(data.deadlineAt, now).replace(/^0/, "");
  return <>
    <div className="loyalty" role="progressbar" aria-label="Loyalty" aria-valuenow={loyalty}>
      <span>Loyalty {loyalty === undefined ? "—" : loyalty + "%"}</span>
      <div className="stamps" aria-hidden="true">
        {Array.from({ length: 10 }, (_, i) => <span key={i} className={i < stamps ? "filled" : ""} />)}
      </div>
    </div>
    <div className="countdown" role="timer" aria-label="Time remaining">
      <span>Offer <br />ends in</span>
      <b className="big">{remaining}</b>
    </div>
  </>;
}

function Chat({ events, replay }: { events: CaseEvent[]; replay: (tape: TapeEvent) => void }) {
  const chat = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  // Existing history is already on the page. Only animate subsequent arrivals.
  const [initialSequence] = useState(() => events.at(-1)?.sequence ?? 0);
  useLayoutEffect(() => {
    const log = chat.current;
    if (!log) return;
    // When the phone layout turns into a scrolling desktop column, keep
    // the latest note in view unless the reader has scrolled back.
    const follow = () => {
      if (following.current) log.scrollTop = log.scrollHeight;
    };
    follow();
    const observer = new ResizeObserver(follow);
    observer.observe(log);
    return () => observer.disconnect();
  }, [events]);
  return <section className="chat" aria-label="Case messages">
    <h2>The kidnappers</h2>
    <div className="messages" role="log" aria-label="Messages" ref={chat} tabIndex={0}
      onScroll={e => {
        const el = e.currentTarget;
        following.current = el.scrollHeight - el.clientHeight - el.scrollTop < 24;
      }}>
      {!events.length && <p>Waiting for the first note…</p>}
      {events.map(event => isTape(event)
        ? <button key={event.sequence} className="arrived" onClick={() => replay(event)}>
            Watch tape {tapeNumber(event)}
          </button>
        : <div key={event.sequence} className={`message ${event.speaker}${event.sequence > initialSequence ? " incoming" : ""}`}>
            <strong>{event.speaker === "Kevin" ? "Kevin" : "The Boss"}</strong>
            <p>{event.text}</p>
          </div>)}
    </div>
  </section>;
}

type Sample = typeof proofs[number][0];

declare const __DESK_PREVIEWS__: Record<Sample, string>;

function Proof({ data, disabled, send, skip, playing }: {
  playing?: number;
  skip?: () => void;
  data: CaseData; disabled: boolean; send: (sample: Sample | "honour" | File) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const recorded = supportsSampleProof(data.demo, data);
  return <section className="proof" aria-label="Proof choices">
    <div className="proof-title">
      <div>
        <h2>{data.status === "joined" ? "Win your toy back" : "Send proof"}</h2>
        {recorded && <small>Sample photos, recorded verdicts</small>}
      </div>
      {skip && <button className="text-action skip" disabled={disabled} onClick={skip}>
        {playing === 3 ? "Let them join" : `Skip to tape ${(playing ?? 0) + 1}`}
      </button>}
    </div>
    {recorded && <div className="photo-strip">{proofs.map(([id, file, description]) =>
      <button key={id} disabled={disabled} onClick={() => send(id)} title={file} aria-label={`Send proof: ${file}. ${description}. Recorded verdict.`}>
        <img src={__DESK_PREVIEWS__[id]} alt="" />
        <span>{file}</span>
      </button>)}</div>}
    {(!recorded || data.frameWidth === undefined) && <div className="real-proof">
      <p id="proof-privacy">{proofPrivacy}</p>
      <button className="action" disabled={disabled} aria-describedby="proof-privacy"
        onClick={() => picker.current?.click()}>Choose proof photo</button>
      <input type="file" ref={picker} hidden disabled={disabled} accept="image/*" onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) send(file);
      }} />
    </div>}
    {data.canReleaseOnHonour &&
      <button className="text-action honour" disabled={disabled} onClick={() => send("honour")}>
        I’ve done the chore. Release on honour
      </button>}
  </section>;
}

function CaseHeader({ owner, disabled, sample }: { sample: boolean; owner: Credentials | null; disabled: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const end = useMutation(api.cases.end);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function endCase() {
    if (!owner || busy) return;
    setBusy(true);
    try {
      await end(owner);
      forget(owner.viewToken);
      window.location.replace("/ended");
    } catch (e) {
      setError(messageFor(e));
      setBusy(false);
    }
  }
  return <header className="site-head case-head">
    <Logo />
    {sample && <small>AI-made sample</small>}
    {owner ? <button className="text-action" disabled={disabled || busy}
      onClick={() => dialog.current?.showModal()}>End case</button> : <strong>View only</strong>}
    {owner && <dialog ref={dialog} aria-labelledby="end-title">
      <h2 id="end-title">End this case?</h2>
      <p>This deletes your case and photos. Any shared release papers will stop working.</p>
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button className="action danger" disabled={busy || disabled} onClick={() => void endCase()}>End case</button>
        <button className="text-action" disabled={busy} onClick={() => dialog.current?.close()}>Keep playing</button>
      </div>
    </dialog>}
  </header>;
}

function LiveCase({ data, events, owner, connected }: {
  data: CaseData; events: CaseEvent[]; owner: Credentials | null; connected: boolean;
}) {
  const submit = useMutation(api.cases.submitProof);
  const uploadProof = useAction(api.vision.checkProof);
  const honour = useMutation(api.cases.honour);
  const ignore = useMutation(api.cases.ignoreThem);
  const [skipping, setSkipping] = useState(false);
  const [sending, setSending] = useState<"photo" | "instant">();
  const [error, setError] = useState("");
  const [dismissed, setDismissed] = useState(0);
  const [read, setRead] = useState(0);
  const [inspecting, setInspecting] = useState(false);
  const [replaying, setReplaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [recording, setRecording] = useState<{ tape: TapeEvent; seen: number; play: number }>();
  const stage = useRef<HTMLDivElement>(null);
  const joined = data.status === "joined";
  // A case that is already joined, or a card restored after replay, stays still.
  const [animateJoin, setAnimateJoin] = useState(!joined);
  const pending = !!sending || data.proofExpiresAt !== null;
  const tapes = events.filter(isTape);
  const { feedback, heading, rejected } = proofFeedback(events, pending, dismissed);
  const feedbackId = feedback?.sequence ?? 0;
  const reading = !!feedbackId && (feedbackId > read || inspecting);
  const upcoming = nextTape(tapes, recording?.seen ?? 0, ended, reading || pending);

  // A verdict remains beside the choices until dismissed or superseded.
  // Give it a quiet reading interval before auto-playing the next tape.
  useEffect(() => {
    if (!feedbackId || inspecting) return;
    let id: number;
    function waitForReader() {
      clearTimeout(id);
      if (!document.hidden) id = window.setTimeout(() => setRead(feedbackId), 8000);
    }
    waitForReader();
    document.addEventListener("visibilitychange", waitForReader);
    return () => {
      clearTimeout(id);
      document.removeEventListener("visibilitychange", waitForReader);
    };
  }, [feedbackId, inspecting]);

  useEffect(() => {
    if (!upcoming || joined) return;
    setEnded(false);
    setRecording({ tape: upcoming, seen: upcoming.sequence, play: 0 });
  }, [upcoming, joined]);

  function replay(tape: TapeEvent) {
    if (joined) setAnimateJoin(false);
    setReplaying(joined);
    setEnded(false);
    setRecording(previous => ({ tape, seen: Math.max(previous?.seen ?? 0, tape.sequence), play: (previous?.play ?? 0) + 1 }));
    requestAnimationFrame(() => stage.current?.scrollIntoView({ block: "center" }));
  }

  async function send(sample: Sample | "honour" | File) {
    if (!owner || pending || skipping || !connected) return;
    setSending(sample instanceof File ? "photo" : "instant");
    if (feedback) setDismissed(feedback.sequence);
    setInspecting(false);
    setError("");
    try {
      if (sample instanceof File) {
        let jpeg;
        try { jpeg = await encodePhoto(sample, 768); }
        catch (cause) {
          setError(cause instanceof Error ? cause.message : "Try another photo.");
          return;
        }
        await uploadProof({ ...owner, jpeg });
      } else if (sample === "honour") await honour(owner);
      else await submit({ ...owner, sample });
    } catch (cause) {
      setError(messageFor(cause, sample instanceof File));
    } finally {
      setSending(undefined);
    }
  }

  const tape = recording?.tape;
  const card = joined && !replaying;
  const canSkip = data.demo && !joined && !pending && ended && tape && tape.sequence === tapes.at(-1)?.sequence;
  async function skip() {
    if (!owner || !tape || !canSkip || skipping || !connected) return;
    setSkipping(true);
    setError("");
    try {
      // The phone layout can move a proof under a second tap. Keep the
      // controls disabled through the double tap while Convex updates live.
      await Promise.all([
        ignore({ ...owner, seenTape: tapeNumber(tape) }),
        new Promise(resolve => window.setTimeout(resolve, 500)),
      ]);
      setRead(feedbackId);
      setInspecting(false);
    } catch (cause) {
      setError(messageFor(cause));
    } finally {
      setSkipping(false);
    }
  }

  return <main className="live wrap">
    <div className="case-heading">
      <div className="case-name">
        <h1 className={data.toyName.length > 22 ? "big long" : "big"}>{data.toyName}</h1>
        <span className={joined ? "joined" : "held"}>{joined ? "Joined the gang" : "still held"}</span>
      </div>
      {!joined && <Timer data={data} connected={connected} />}
    </div>
    <div className="worktop">
      <div className="case-actions">
        <div ref={stage} className="stage">
          {card ? <Membership data={data} animate={animateJoin} /> : tape && data.toyPhoto ?
            <TapePlayer key={`${tape.sequence}-${recording.play}`} photo={data.toyPhoto} scene={tape.scene}
              tapeNumber={tapeNumber(tape)} mouth={data.mouth} frameWidth={data.frameWidth} onEndedChange={setEnded} />
            : <div className="waiting" role="status">{data.toyPhoto ? "Waiting for tape 1…" : "Photo unavailable."}</div>}
        </div>
        <div className={data.chore.length > 36 ? "task long" : "task"}>
          <h2 className="big">{data.chore}</h2>
          <p>Show a {data.proofObject}</p>
        </div>
        {joined && replaying && <div className="replay">
          <button className="text-action" onClick={() => setReplaying(false)}>Back to membership card</button>
          {data.frameWidth !== undefined && <small>AI-made sample</small>}
        </div>}
        {pending && <p className="checking" role="status">
          {sending === "instant" ? "Sending…" : "The Boss is finding his glasses."}
        </p>}
        {error === lostGlasses ? <p className="checking" role="status">{error} No try used.</p>
          : error && <p className="notice" role="alert">{error}</p>}
        {owner ? <Proof data={data} disabled={!connected || pending || skipping} send={sample => void send(sample)}
          playing={tape && tapeNumber(tape)} skip={canSkip ? () => void skip() : undefined} />
          : data.proofInChat ? <div className="watching chat-return">
            <strong>Playing in Telegram?</strong>
            <p>{data.demo ? "Reply 1, 2 or 3 in the chat to send a sample photo." :
              `Send your proof photo with a ${data.proofObject} in the chat.`}</p>
            <a className="text-action" href={`https://t.me/${TELEGRAM_BOT_USERNAME}`}>Back to Telegram</a>
          </div> : <p className="watching">You’re watching live. Only the owner can send proof.</p>}
      </div>
      <div className="inbox">
        {feedback && <div className={`verdict${rejected ? " rejected" : ""}`}
          role="status" onMouseEnter={() => setInspecting(true)}
          onMouseLeave={() => setInspecting(false)} onFocus={() => setInspecting(true)} onBlur={() => setInspecting(false)}>
          <b>{heading}</b>{feedback.recorded && <span>Recorded verdict</span>}
          <p>{verdictLine(feedback)}</p>
          <button aria-label="Dismiss verdict" className="dismiss" onClick={() => {
            setDismissed(feedback.sequence);
            setInspecting(false);
          }}>×</button>
        </div>}
        <Chat events={events} replay={replay} />
      </div>
    </div>
  </main>;
}

export function CasePage({ viewToken, connected }: { viewToken: string; connected: boolean }) {
  const data = useQuery(api.cases.get, { viewToken });
  const events = useQuery(api.cases.events, { viewToken });
  const owner = credentials(viewToken);
  const seen = useRef(false);
  useEffect(() => {
    if (data) seen.current = true;
    if (data === null) forget(viewToken);
  }, [data, viewToken]);

  if (data === undefined || events === undefined) return <Notice heading="Picking up the signal…" loading />;
  if (!data) return seen.current
    ? <Notice heading="Case ended." text="The case and its photos are gone." />
    : <Notice heading="That case link has expired." text="The case may have ended. Demo cases last 24 hours." />;
  return <>
    <CaseHeader owner={owner} disabled={!connected} sample={data.status === "held" && data.frameWidth !== undefined} />
    {data.status === "freed" ? <Freed data={data} events={events} owner={owner} connected={connected} />
      : <LiveCase data={data} events={events} owner={owner} connected={connected} />}
  </>;
}
