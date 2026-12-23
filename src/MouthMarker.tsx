import type { PointerEvent } from "react";
import type { Mouth } from "./components/tapeScene";
import { positionMouth } from "./upload";
import "./MouthMarker.css";

const pct = (n: number) => (n * 100).toFixed(1) + "%";
const moves: Record<string, [number, number]> = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
};

export function MouthMarker({ photo, mouth, change }: {
  photo: string; mouth: Mouth; change: (value: Mouth) => void;
}) {
  function place(x: number, y: number) {
    const round = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 1000) / 1000;
    change(positionMouth({ ...mouth, x: round(x), y: round(y) }));
  }
  function drag(event: PointerEvent<HTMLButtonElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    place((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
  }
  return (
    <button type="button" className="marker" aria-label="Move mouth with arrow keys or drag"
      aria-description={`Horizontal ${pct(mouth.x)}, vertical ${pct(mouth.y)}`}
      aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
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
