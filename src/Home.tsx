import { useRef, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../convex/_generated/api";
import { sampleScene, samples } from "./samples";
import { casePath, lastCase, messageFor, remember } from "./site";
import { Logo, ToyCut, ToyOutline } from "./Art";
import "./home.css";
import { OwnToy } from "./OwnToy";
import { TapePlayer } from "./components/TapePlayer";

const [robot, teddy, soldier] = samples;
const offers = [
  { toy: teddy, detail: "Was yours. Now only" },
  { toy: robot, detail: "Reads own lines" },
  { toy: soldier, detail: "Tells us nothing" },
];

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
    <header className="site-head home-head">
      <Logo />
      <nav aria-label="Game options">
        <button type="button" className="action telegram-link" disabled={!connected || !!pending}
          aria-busy={pending === "telegram"} aria-label="Play for real on Telegram" onClick={() => void telegram()}>
          {pending === "telegram" ? "Opening…" : <span><span className="wide">Play on </span>Telegram</span>}
        </button>
        <button type="button" className="text-action" onClick={() => help.current?.showModal()}>How to play</button>
      </nav>
    </header>
    <main>
      <section className="wrap pitch">
        <div>
          <h1><img src="/note.svg" width="936" height="392" alt="We have your teddy" /></h1>
          <p>Two useless kidnappers want proof of a clean desk. You have 90 seconds before he likes it there.</p>
          {resume && <a className="text-action resume" href={casePath(resume)}>Return to my case</a>}
        </div>
        <figure className="preview">
          <TapePlayer photo={teddy.photo} mouth={teddy.mouth} frameWidth={teddy.frameWidth}
            tapeNumber={2} scene={sampleScene(teddy, 2)} />
          <figcaption>AI-made sample</figcaption>
        </figure>
      </section>
      {error && <p className="notice wrap" role="alert">{error}</p>}
      <section className="flyer" aria-label="Pick a toy to start">
        <div className="offers">
          {offers.map(({ toy, detail }) => <button type="button" className="offer" key={toy.id}
            aria-label={`Take ${toy.name}`} aria-describedby={toy.id} aria-busy={pending === toy.id} disabled={!connected || !!pending}
            onClick={() => void start({
              toy: { sample: toy.id }, toyName: toy.name, chore: "Clean your desk", demo: true,
            }).then(setError)}>
            <span className="product"><ToyCut src={toy.photo} name={toy.name} /></span>
            <span className="offer-copy"><strong>{toy.name}</strong><span>{detail}</span></span>
            <span className="price big" id={toy.id}><b>1</b> <span>clean<br />desk</span></span>
            <span className="take">{pending === toy.id ? "Starting…" : `Take ${toy.name}`}</span>
          </button>)}
          <button type="button" className="offer" aria-label="Use my own toy" aria-describedby="custom-price"
            disabled={!connected || !!pending} onClick={() => setOwn(true)}>
            <span className="product"><ToyOutline /></span>
            <span className="offer-copy"><strong>Your toy</strong><span>Send us a photo</span></span>
            <span className="price big" id="custom-price"><b>1</b> <span>chore<br />you pick</span></span>
            <span className="take">Use my toy</span>
          </button>
        </div>
      </section>
    </main>
    <footer className="fine-print">
      <p className="wrap">We accept chores only. No cash, no cards. One toy per household. Kevin is not an offer. Toy pictures are AI-made samples.</p>
    </footer>
    <dialog ref={help} aria-labelledby="help-title">
      <form method="dialog">
        <button className="text-action close-help">Close</button>
        <h2 id="help-title">How to play</h2>
        <ol>
          <li>Pick a sample toy for a 90-second case or upload your own toy and choose a deadline.</li>
          <li>Playing in Telegram? Tap Start and reply <strong>DEMO</strong> for the same 90-second game.</li>
          <li>Watch the tapes. Send proof of your chore with the requested object in the photo. The sample photos use recorded checks.</li>
          <li>Get your toy back before time runs out. Too late? You can still win a new gang member back.</li>
        </ol>
        <p>Real cases and photos are deleted 30 days after the deadline or when you end the case. Telegram players can send STOP. Photon keeps message records.</p>
        <button className="action">Pick a toy</button>
      </form>
    </dialog>
  </>;
}
