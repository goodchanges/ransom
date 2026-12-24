import { useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { tapeScene } from "../convex/lib/lines";
import { TapePlayer } from "./components/TapePlayer";
import { Logo, ToyCut } from "./Art";
import { verdictLine } from "./samples";
import { Notice } from "./Notice";
import { isTape, messageFor, papersPath, type CaseData, type CaseEvent, type Credentials } from "./site";
import "./endings.css";

// Draw the bars as ink so they survive printing with backgrounds turned off.
function Barcode() {
  return <svg className="barcode" viewBox="0 0 120 20" preserveAspectRatio="none" aria-hidden="true">
    <path fill="none" stroke="currentColor" d="M1 0v20m3-20v20m6-20v20m2-20v20m3-20v20m8-20v20m2-20v20m5-20v20m5-20v20m2-20v20m8-20v20m5-20v20m4-20v20m2-20v20m7-20v20m2-20v20m7-20v20m6-20v20m2-20v20m3-20v20m6-20v20m5-20v20m6-20v20m9-20v20m2-20v20m5-20v20m3-20v20" />
    <path fill="none" stroke="currentColor" strokeWidth="3" d="M7 0v20m12-20v20m9-20v20m13-20v20m7-20v20m11-20v20m10-20v20m6-20v20m11-20v20m10-20v20m7-20v20m3-20v20m7-20v20" />
  </svg>;
}

function ToyPortrait({ data }: { data: CaseData }) {
  if (!data.toyPhoto) return null;
  return <figure className="toy-portrait">
    {data.frameWidth !== undefined
      ? <><ToyCut src={data.toyPhoto} name={data.toyName} /><figcaption>AI-made sample</figcaption></>
      : <img src={data.toyPhoto} alt={data.toyName} />}
  </figure>;
}

export function Membership({ data, animate }: { data: CaseData; animate: boolean }) {
  const size = data.toyName.length > 24 ? "long" : data.toyName.length > 12 ? "medium" : "short";
  return <div className="club" role="status">
    <div className={animate ? "membership joining" : "membership"}>
      <div className="club-name">
        <img src="/bandit.svg" alt="" width="42" height="39" />
        Gang membership card
        <strong className="big">003</strong>
      </div>
      <div className="club-info">
        <ToyPortrait data={data} />
        <div className="member">
          <h2 className={`big ${size}`}>{data.toyName}</h2>
          <p>Full biscuit privileges.</p>
          <Barcode />
        </div>
      </div>
      <div className="club-foot"><span>Signed by Kevin</span><b>Valid until won back</b></div>
    </div>
  </div>;
}

function payment(chore: string) {
  return /^clean (?:(?:my|your|the|a) )?desk[.!?]*$/i.test(chore) ? "1 clean desk" : chore;
}

export function Freed({ data, events, owner, connected }: {
  data: CaseData; events: CaseEvent[]; owner: Credentials | null; connected: boolean;
}) {
  const share = useMutation(api.cases.sharePapers);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const last = events.at(-1);
  const player = useRef<HTMLDivElement>(null);
  const [outtake, setOuttake] = useState<{ number: 1 | 2 | 3; play: number }>();
  const playing = outtake?.number;
  const won = data.release === "wonBack";

  async function issue() {
    if (!owner || busy) return;
    setBusy(true);
    try {
      const { shareToken } = await share(owner);
      window.location.assign(papersPath(shareToken));
    } catch (cause) {
      setBusy(false);
      setError(messageFor(cause));
    }
  }

  return <main className="freed">
    <div className="release">
      <div className="wrap release-offer">
        {playing && data.toyPhoto ? <div className="outtakes" ref={player} tabIndex={-1}>
          <TapePlayer key={outtake.play} photo={data.toyPhoto} scene={tapeScene(data.lineSeed, playing)}
            tapeNumber={playing} mouth={data.mouth} frameWidth={data.frameWidth} />
          <div className="outtake-controls">
            <button className="text-action" onClick={() => setOuttake(undefined)}>Back to photo</button>
            {data.frameWidth !== undefined && <small>AI-made sample</small>}
          </div>
        </div> : <ToyPortrait data={data} />}
        <div className="release-copy">
          <strong>{won ? "Won back" : "On time"}</strong>
          <h1 className={data.toyName.length > 24 ? "big long" : "big"}>{data.toyName} is free.</h1>
          <p>Paid in full: <b className={data.chore.length > 40 ? "big long" : "big"}>{payment(data.chore)}</b></p>
          {error && <p className="notice" role="alert">{error}</p>}
          <div className="actions">
            {owner && <button className="action" onClick={() => void issue()} disabled={!connected || busy}>
              {busy ? "Making papers…" : "Share release papers"}
            </button>}
            <a className="text-action" href="/">Play again</a>
          </div>
        </div>
      </div>
    </div>
    <div className="wrap release-notes">
      {last && !isTape(last) && <blockquote>
        <div><b>The Boss</b>{last.recorded && <small>Recorded verdict</small>}</div>
        <p>{verdictLine(last)}</p>
      </blockquote>}
      {data.toyPhoto && data.missedTapes.length > 0 && <section className="extras">
        <h2>Kevin kept filming</h2>
        {data.missedTapes.map(number =>
          <button className="text-action" key={number} onClick={() => {
            setOuttake(previous => ({ number, play: (previous?.play ?? 0) + 1 }));
            requestAnimationFrame(() => player.current?.focus());
          }}>Play tape {number}</button>)}
      </section>}
    </div>
  </main>;
}

export function Papers({ shareToken }: { shareToken: string }) {
  const papers = useQuery(api.cases.papers, { shareToken });
  const [copy, setCopy] = useState<"idle" | "copied" | "manual">("idle");
  const link = window.location.origin + papersPath(shareToken);
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setCopy("copied");
    } catch {
      setCopy("manual");
    }
  }
  if (papers === undefined) return <Notice heading="Finding the paperwork…" loading />;
  if (!papers) return <Notice heading="These papers have expired." text="The case may have ended." />;
  return <>
    <header className="site-head"><Logo /></header>
    <main className="papers wrap">
      <article className="receipt">
        <h1>Release papers</h1>
        <p>Ransom toy returns department</p>
        <dl>
          <div><dt>Released</dt><dd className="big">{papers.toyName}</dd></div>
          <div><dt>Result</dt><dd>{papers.release === "wonBack" ? "Won back" : "On time"}</dd></div>
          <div><dt>Chores accepted</dt><dd>1</dd></div>
          <div><dt>Money owed</dt><dd>None</dd></div>
        </dl>
        <p><b>Signed by the Boss</b></p>
        <p>kevin would like visiting hours</p>
        <Barcode />
      </article>
      <div className="actions">
        <button className="action" onClick={() => void copyLink()}>
          <span aria-live="polite">{copy === "copied" ? "Link copied" : "Copy share link"}</span>
        </button>
        <button className="text-action" onClick={() => window.print()}>Print papers</button>
      </div>
      {copy === "manual" && <input readOnly autoFocus aria-label="Copy share link" value={link} onFocus={e => e.target.select()} />}
    </main>
  </>;
}
