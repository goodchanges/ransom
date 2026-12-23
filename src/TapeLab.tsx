import { useEffect, useState, type PointerEvent } from "react";
import { TapePlayer, type TapeProps } from "./components/TapePlayer";
import { sceneText, type Scene } from "../convex/lib/lines";
import { samples, sampleScene } from "./samples";
import { teddyCrops } from "./labCrops";
import "./TapeLab.css";

type Tape = TapeProps["tapeNumber"];
type Mouth = TapeProps["mouth"];
const tapes = [1, 2, 3] as const;
const pct = (n: number) => (n * 100).toFixed(1) + "%";

function Masthead() {
  return (
    <header className="masthead">
      <h1 aria-label="Ransom Tape Lab">
        <span className="letters" aria-hidden="true">
          {Array.from("RANSOM", letter => <b key={letter}>{letter}</b>)}
        </span>
        <span className="lab-name">Tape lab</span>
      </h1>
      <svg className="cassette" viewBox="0 0 280 85" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
        <path d="M1 63C62 88 87 1 44 18S85 95 128 54S54 18 95 51S161 60 196 62" />
        <g transform="translate(168 2) rotate(9)">
          <rect width="106" height="64" rx="4" fill="#242220"/>
          <rect x="6" y="6" width="94" height="43" rx="3" fill="#fffdf0"/>
          <path stroke="#ed3926" strokeWidth="6" d="M8 35h90"/>
          <path d="M20 13h62m-68 5h78" strokeWidth="1.6"/>
          <rect x="20" y="24" width="66" height="19" rx="9" fill="#252423"/>
          <path stroke="#f4f2e9" strokeWidth="8" d="M44 33h19"/>
          {[31, 75].map(x => <circle key={x} cx={x} cy="33" r="5.8" stroke="white" strokeDasharray="4 1"/>)}
          <path d="M16 63l4-11h66l4 11z" stroke="#77746c" strokeWidth="1.5"/>
        </g>
      </svg>
    </header>
  );
}

const moves: Record<string, [number, number]> = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
};

function Marker({ photo, mouth, change }: {
  photo: string; mouth: Mouth; change: (value: Mouth) => void;
}) {
  function place(x: number, y: number) {
    const round = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 1000) / 1000;
    change({ ...mouth, x: round(x), y: round(y) });
  }
  function drag(event: PointerEvent<HTMLButtonElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    place((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
  }
  return (
    <button type="button" className="marker" aria-label="Move mouth with arrow keys or drag"
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); drag(e); }}
      onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(e); }}
      onKeyDown={e => {
        const move = moves[e.key];
        if (!move) return;
        e.preventDefault();
        const step = e.shiftKey ? 0.01 : 0.001;
        place(mouth.x + step * move[0], mouth.y + step * move[1]);
      }}>
      <img src={photo} draggable={false} alt="" />
      <span style={{ left: pct(mouth.x), top: pct(mouth.y), width: pct(mouth.width) }} />
    </button>
  );
}

function CopySettings({ settings }: { settings: TapeProps }) {
  const [status, setStatus] = useState<"idle" | "done" | "manual">("idle");
  const json = JSON.stringify(settings, null, 2);
  async function copy() {
    try {
      await navigator.clipboard.writeText(json);
      setStatus("done");
    } catch {
      setStatus("manual");
    }
  }
  return (
    <>
      <button className="copy" type="button" onClick={copy}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" aria-hidden="true">
          <path d="M9 8h12v13H9zM5 16H3V3h12v2" />
        </svg>
        <span aria-live="polite">{status === "done" ? "Settings copied" : "Copy settings"}</span>
      </button>
      {status === "manual" && <textarea aria-label="Copy these settings" value={json} readOnly autoFocus onFocus={e => e.target.select()} />}
    </>
  );
}

// These fixtures run through the same photo loader as an upload. Generate
// them locally from the sample so there are no extra assets in production.
function useCroppedPhotos() {
  const [photos, setPhotos] = useState<string[]>([]);
  useEffect(() => {
    const image = new Image();
    const urls: string[] = [];
    let active = true;
    image.onload = () => {
      teddyCrops.forEach(({ x, y, width, height }, index) => {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d")!.drawImage(image, -x, -y);
        canvas.toBlob(blob => {
          if (!active || !blob) return;
          urls[index] = URL.createObjectURL(blob);
          setPhotos([...urls]);
        }, "image/jpeg", 0.95);
      });
    };
    image.src = samples[1].photo;
    return () => {
      active = false;
      urls.forEach(url => URL.revokeObjectURL(url));
    };
  }, []);
  return photos;
}

function parseScene(script: string): Scene | undefined {
  const lines: Scene[number][] = [];
  for (const row of script.trim().split(/\r?\n/)) {
    const [speaker, ...parts] = row.split(":");
    const text = parts.join(":").trim();
    if (!text || (speaker !== "Toy" && speaker !== "Kevin" && speaker !== "Boss")) return;
    lines.push({ speaker, text });
  }
  return lines.length === 3 ? lines : undefined;
}

const inputs = [...samples, ...teddyCrops];

export default function TapeLab() {
  const photos = useCroppedPhotos();
  const [selected, setSelected] = useState(1);
  const [tape, setTape] = useState<Tape>(1);
  const [edits, setEdits] = useState(() => inputs.map((s, i) => ({
    mouth: s.mouth as Mouth, scripts: tapes.map(n => sceneText(sampleScene(samples[i] ?? samples[1], n))),
  })));
  const sample = inputs[selected]!;
  const photo = "photo" in sample ? sample.photo : photos[selected - samples.length]!;
  const edit = edits[selected]!;
  const { mouth, scripts } = edit;
  const script = scripts[tape - 1]!;
  const parsed = parseScene(script);
  const scene = parsed ?? sampleScene(samples[selected] ?? samples[1], tape);
  const settings: TapeProps = { photo, mouth, scene, tapeNumber: tape };
  if ("frameWidth" in sample) settings.frameWidth = sample.frameWidth;

  function update(changes: Partial<typeof edit>) {
    setEdits(all => all.map((e, i) => i === selected ? { ...e, ...changes } : e));
  }
  function setMouth(value: Mouth) {
    update({ mouth: value });
  }

  return (
    <main className="lab">
      <title>Ransom · Tape lab</title>
      <Masthead />
      <div className="workbench">
        <div className="monitor">
          <div className="slate">
            <strong>TAPE 0{tape}</strong>
            <span>{sample.name}</span>
            <small>AI-made sample</small>
          </div>
          <TapePlayer {...settings} />
          <div className="toys" role="group" aria-label="Choose a toy">
            {samples.map(({ name, photo }, i) => (
              <button key={name} type="button" onClick={() => setSelected(i)} aria-pressed={selected === i}>
                <img src={photo} alt="" />
                <span>{name}</span>
              </button>
            ))}
          </div>
          <fieldset className="crop-tests">
            <legend>Upload framing</legend>
            {teddyCrops.map(({ name }, i) => (
              <button type="button" key={name} disabled={!photos[i]} aria-pressed={selected === samples.length + i}
                onClick={() => setSelected(samples.length + i)}>{name}</button>
            ))}
          </fieldset>
        </div>
        <section className="editor" aria-label="Edit tape">
          <div className="row">
            <h2>Mouth position</h2>
            <button className="reset" type="button" onClick={() => setMouth(sample.mouth)}>Reset</button>
          </div>
          <p>Drag the marker or use the arrow keys.</p>
          <Marker photo={photo} mouth={mouth} change={setMouth} />
          <output className="coords">X {pct(mouth.x)} &nbsp; Y {pct(mouth.y)}</output>
          <label className="row width-label" htmlFor="width">Mouth width <span>{pct(mouth.width)}</span></label>
          <input id="width" type="range" min="1" max="25" step="0.1"
            value={(mouth.width * 100).toFixed(1)} aria-valuetext={pct(mouth.width)}
            onChange={e => setMouth({ ...mouth, width: Number(e.target.value) / 100 })} />
          <div className="row script-row">
            <h2><label htmlFor="script">Scene</label></h2>
            <div role="group" aria-label="Choose tape">
              {tapes.map(n => <button key={n} type="button" aria-pressed={n === tape}
                aria-label={`Tape ${n}`} onClick={() => setTape(n)}>{n}</button>)}
            </div>
          </div>
          <p id="format">Write three lines using Toy, Kevin or Boss. For example, “Kevin: pancakes”.</p>
          <textarea id="script" rows={6} value={script} aria-invalid={!parsed} aria-describedby="format"
            onChange={e => update({ scripts: scripts.map((s, i) => i === tape - 1 ? e.target.value : s) })} />
          {parsed ? <CopySettings key={JSON.stringify(settings)} settings={settings} />
            : <p role="status">Finish all three lines to preview your edit. The sample is playing.</p>}
        </section>
      </div>
    </main>
  );
}
