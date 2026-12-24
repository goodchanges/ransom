import { useRef, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../convex/_generated/api";
import { sampleScene, samples } from "./samples";
import { casePath, lastCase, messageFor, remember } from "./site";
import { Icon, Logo, TapeLabel, Underline } from "./Art";
import { OwnToy } from "./OwnToy";
import { TapePlayer } from "./components/TapePlayer";

const [robot, teddy, soldier] = samples;
const toys = [teddy, robot, soldier] as const;

export function Home({ connected }: { connected: boolean }) {
  const create = useMutation(api.cases.create);
  const startTelegram = useMutation(api.agent.startLink);

  async function telegram() {
    if (pending || !connected) return;
    setPending("telegram");
    setError("");
    try {
      const link = await startTelegram({});
      window.location.assign(link);
    } catch (cause) {
      setError(messageFor(cause));
    } finally {
      setPending("");
    }
  }
  const [own, setOwn] = useState(false);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const help = useRef<HTMLDialogElement>(null);
  const resume = lastCase();

  async function start(request: Parameters<typeof create>[0]): Promise<string> {
    if (pending || !connected) return "";
    setPending("sample" in request.toy ? request.toy.sample : "own");
    setError("");
    try {
      localStorage.setItem("ransom.storageCheck", "1");
      localStorage.removeItem("ransom.storageCheck");
      const owner = await create(request);
      remember(owner);
      window.location.assign(casePath(owner.viewToken));
      return "";
    } catch (cause) {
      setPending("");
      if (cause instanceof DOMException) return "Allow site storage so you can keep control of your case after a refresh.";
      if (cause instanceof Error && cause.message.includes("Toy approval missing or expired")) {
        return "Your photo check expired. Choose another photo to check it again.";
      }
      if (cause instanceof Error && cause.message.includes("Please describe a chore")) {
        return "Please describe a chore without instructions to the checker.";
      }
      return messageFor(cause);
    }
  }

  if (own) return <OwnToy connected={connected} starting={!!pending} start={start} />;

  return <>
    <header className="site-head">
      <Logo />
      <nav aria-label="Game options">
        <button type="button" className="text-action telegram-link" disabled={!connected || !!pending}
          aria-label="Play for real on Telegram" onClick={() => void telegram()}>
          <Icon name="send" /><span><span className="wide">Play for real on </span>Telegram</span>
        </button>
        <button type="button" className="text-action help-link" aria-label="How to play"
          onClick={() => help.current?.showModal()}><Icon name="help" /><span className="wide">How to play</span></button>
      </nav>
    </header>
    <main className="pitch">
      <div className="demand">
        <h1>We have<br /> your <span>teddy.<Underline /></span></h1>
        <p>Two useless kidnappers want proof of a clean desk. Send a sample photo in <strong>90 seconds</strong> or your toy joins the gang.</p>
      </div>
      <div className="preview">
        <div className="preview-inner">
          <TapePlayer photo={teddy.photo} mouth={teddy.mouth} frameWidth={teddy.frameWidth}
            tapeNumber={2} scene={sampleScene(teddy, 2)} />
          <TapeLabel number={2} name={teddy.name} sample />
          <div className="burst" aria-hidden="true"><b>90</b>SEC DEMO</div>
        </div>
      </div>
      <section className="pick" aria-labelledby="pick-title">
        <h2 id="pick-title">Pick a toy to start
          <svg viewBox="0 0 86 40" aria-hidden="true"><path d="M4 6Q54-2 72 30m-19-7 20 9 4-22" /></svg>
        </h2>
        <div className="snapshots">
          {toys.map((toy, i) => <button type="button" className={`snapshot toy-${i}`} key={toy.id}
            aria-label={`Take ${toy.name}`} disabled={!connected || !!pending} onClick={() => void start({
              toy: { sample: toy.id }, toyName: toy.name, chore: "Clean your desk", demo: true,
            }).then(setError)}>
            <img src={toy.photo} alt="" /><span>{pending === toy.id ? "Starting…" : toy.name}<Icon name="arrow" /></span>
          </button>)}
        </div>
        {error && <p className="notice" role="alert">{error}</p>}
        <button className="other-choice text-action" disabled={!connected || !!pending} onClick={() => setOwn(true)}>
          <Icon name="upload" />Use my own toy
        </button>
        {resume && <a className="text-action resume" href={casePath(resume)}>Return to my case <Icon name="arrow" /></a>}
      </section>
    </main>
    <footer className="home-foot"><Icon name="scissors" /><span>We accept chores only.</span></footer>
    <dialog ref={help} aria-labelledby="help-title">
      <form method="dialog">
        <button className="x" aria-label="Close"><Icon name="close" /></button>
        <h2 id="help-title">How to play</h2>
        <ol>
          <li>Pick a sample toy for a 90-second case or upload your own toy and choose a deadline.</li>
          <li>Playing in Telegram? Tap Start and reply <strong>DEMO</strong> for the same 90-second game.</li>
          <li>Watch the tapes. Send proof of your chore with the requested object in the photo. The sample photos use recorded checks.</li>
          <li>Get your toy back before time runs out. Too late? You can still win a new gang member back.</li>
        </ol>
        <p>Real cases and photos are deleted 30 days after the deadline or when you end the case. Telegram players can send STOP. Photon keeps message records.</p>
        <button className="action">Pick a toy <Icon name="arrow" /></button>
      </form>
    </dialog>
  </>;
}
