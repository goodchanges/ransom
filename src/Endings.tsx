import { useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { tapeScene } from "../convex/lib/lines";
import { TapePlayer } from "./components/TapePlayer";
import { Icon, Logo, TapeLabel, Underline } from "./Art";
import { verdictLine } from "./samples";
import { Notice } from "./Notice";
import { isTape, messageFor, papersPath, type CaseData, type CaseEvent, type Credentials } from "./site";

export function Membership({ data }: { data: CaseData }) {
  return <div className="club" role="status">
    <div className="membership">
      <div className="club-name"><img src="/bandit.svg" alt="" /> Gang membership card</div>
      <div className="club-info">
        {data.toyPhoto && <div className="portrait"><img src={data.toyPhoto} alt={data.toyName} /></div>}
        <div>
          <small>Member 003</small>
          <h2>{data.toyName}</h2>
          <p>Full biscuit privileges.</p>
          <div className="barcode" aria-hidden="true" />
        </div>
      </div>
      <div className="club-foot"><span>Signed by Kevin</span><b>Valid until won back</b></div>
    </div>
  </div>;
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
    {playing && data.toyPhoto ? <div className="outtakes" ref={player} tabIndex={-1}>
      <TapePlayer key={outtake.play} photo={data.toyPhoto} scene={tapeScene(data.lineSeed, playing)}
        tapeNumber={playing} mouth={data.mouth} frameWidth={data.frameWidth} />
      <TapeLabel number={playing} name={data.toyName} sample={data.frameWidth !== undefined} />
      <button className="text-action" onClick={() => setOuttake(undefined)}>Back to photo</button>
    </div> : <figure className="snap">
      {data.toyPhoto && <img src={data.toyPhoto} alt={data.toyName} />}
      <figcaption>{data.toyName}{data.frameWidth !== undefined && <small>AI-made sample</small>}</figcaption>
      <span className="stamp">Free</span>
    </figure>}
    <div className="release">
      <span className="tag">{won ? "Won back" : "On time"}</span>
      <h1>{won ? <>You won {data.toyName} <span>back.<Underline /></span></>
        : <>{data.toyName} is <span>free.<Underline /></span></>}</h1>
      {last && !isTape(last) && <blockquote>
        <b>The Boss</b>{last.recorded && <small>Recorded verdict</small>}
        <p>{verdictLine(last)}</p>
      </blockquote>}
      {error && <p className="notice" role="alert">{error}</p>}
      <div className="actions">
        {owner && <button className="action" onClick={() => void issue()} disabled={!connected || busy}>
          <Icon name="link" />{busy ? "Making papers…" : "Share release papers"}
        </button>}
        <a className="text-action" href="/">Play again <Icon name="arrow" /></a>
      </div>
      {data.toyPhoto && data.missedTapes.length > 0 && <section className="extras">
        <h2>Kevin kept filming</h2>
        {data.missedTapes.map(number =>
          <button className="text-action" key={number} onClick={() => {
            setOuttake(previous => ({ number, play: (previous?.play ?? 0) + 1 }));
            requestAnimationFrame(() => player.current?.focus());
          }}><Icon name="play" /> Play tape {number}</button>)}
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
    <main className="papers">
      <article className="receipt">
        <img src="/bandit.svg" alt="" width="68" />
        <h1>Release papers</h1>
        <p className="subhead">Ransom · Toy returns department</p>
        <dl>
          <div><dt>Released</dt><dd>{papers.toyName}</dd></div>
          <div><dt>Result</dt><dd>{papers.release === "wonBack" ? "Won back" : "On time"}</dd></div>
          <div><dt>Chores accepted</dt><dd>1</dd></div>
          <div><dt>Money owed</dt><dd>None</dd></div>
        </dl>
        <div className="signed">Signed by the Boss <strong className="stamp">Free</strong></div>
        <p>kevin would like visiting hours</p>
        <div className="barcode" aria-hidden="true" />
      </article>
      <div className="actions">
        <button className="action" onClick={() => void copyLink()}><Icon name="link" />
          <span aria-live="polite">{copy === "copied" ? "Link copied" : "Copy share link"}</span>
        </button>
        <button className="text-action" onClick={() => window.print()}><Icon name="print" />Print papers</button>
      </div>
      {copy === "manual" && <input readOnly autoFocus aria-label="Copy share link" value={link} onFocus={e => e.target.select()} />}
    </main>
  </>;
}
