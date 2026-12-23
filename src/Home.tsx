import { useRef, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../convex/_generated/api";
import { sampleScene, samples } from "./samples";
import { casePath, lastCase, messageFor, remember } from "./site";
import { Icon, Logo, TapeLabel, Underline } from "./Art";
import { TapePlayer } from "./components/TapePlayer";

const [robot, teddy, soldier] = samples;
const toys = [teddy, robot, soldier] as const;

export function Home({ connected }: { connected: boolean }) {
  const create = useMutation(api.cases.create);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const help = useRef<HTMLDialogElement>(null);
  const resume = lastCase();

  async function start(toy: typeof toys[number]) {
    if (pending || !connected) return;
    setPending(toy.id);
    setError("");
    try {
      localStorage.setItem("ransom.storageCheck", "1");
      localStorage.removeItem("ransom.storageCheck");
      const owner = await create({ toy: { sample: toy.id }, toyName: toy.name, chore: "Clean your desk", demo: true });
      remember(owner);
      window.location.assign(casePath(owner.viewToken));
    } catch (cause) {
      setPending("");
      setError(cause instanceof DOMException
        ? "Allow site storage so you can keep control of your case after a refresh."
        : messageFor(cause));
    }
  }

  return <>
    <header className="site-head">
      <Logo />
      <button type="button" className="text-action" onClick={() => help.current?.showModal()}><Icon name="help" />How to play</button>
    </header>
    <main className="pitch">
      <div className="demand">
        <h1>We have<br /> your <span>teddy.<Underline /></span></h1>
        <p>Two useless kidnappers. One chore. Get it done in <strong>90 seconds</strong> or your toy joins the gang.</p>
      </div>
      <div className="preview">
        <div className="preview-inner">
          <TapePlayer photo={teddy.photo} mouth={teddy.mouth} frameWidth={teddy.frameWidth}
            tapeNumber={1} scene={sampleScene(teddy, 1)} />
          <TapeLabel number={1} name={teddy.name} sample />
          <div className="burst" aria-hidden="true"><b>90</b>SEC DEMO</div>
        </div>
      </div>
      <section className="pick" aria-labelledby="pick-title">
        <h2 id="pick-title">Pick a toy to start
          <svg viewBox="0 0 86 40" aria-hidden="true"><path d="M4 6Q54-2 72 30m-19-7 20 9 4-22" /></svg>
        </h2>
        <div className="snapshots">
          {toys.map((toy, i) => <button type="button" className={`snapshot toy-${i}`} key={toy.id}
            aria-label={`Take ${toy.name}`} disabled={!connected || !!pending} onClick={() => void start(toy)}>
            <img src={toy.photo} alt="" /><span>{pending === toy.id ? "Starting…" : toy.name}<Icon name="arrow" /></span>
          </button>)}
        </div>
        {error && <p className="notice" role="alert">{error}</p>}
        <div className="other-choice">
          <span><Icon name="upload" />Use my own toy</span> <small>Coming soon</small>
        </div>
        {resume && <a className="text-action resume" href={casePath(resume)}>Return to my case <Icon name="arrow" /></a>}
      </section>
    </main>
    <footer className="home-foot"><Icon name="scissors" /><span>We accept chores only.</span></footer>
    <dialog ref={help} aria-labelledby="help-title">
      <form method="dialog">
        <button className="x" aria-label="Close"><Icon name="close" /></button>
        <h2 id="help-title">How to play</h2>
        <ol>
          <li>Pick a toy. The kidnappers start a 90-second clock.</li>
          <li>Watch the tapes and send a sample photo of a clean desk with a spoon. The demo uses scripted, recorded outcomes. No live AI check runs.</li>
          <li>Get your toy back before time runs out. Too late? You can still win a new gang member back.</li>
        </ol>
        <button className="action">Pick a toy <Icon name="arrow" /></button>
      </form>
    </dialog>
  </>;
}
