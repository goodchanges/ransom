import { useEffect, useRef, useState } from "react";
import { drawTape, filmStock } from "./components/drawTape";
import type { Mouth } from "./components/tapeScene";

export function MouthPreview({ photo, mouth }: { photo: string; mouth: Mouth }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [stock, setStock] = useState<HTMLCanvasElement>();

  useEffect(() => {
    const image = new Image();
    image.onload = () => setStock(filmStock(image, 1));
    image.src = photo;
    return () => { image.onload = null; };
  }, [photo]);

  // Hold the tape camera still. After each edit, open and close the jaw
  // briefly, then leave the cut visible even with reduced motion enabled.
  useEffect(() => {
    const screen = canvas.current;
    if (!stock || !screen) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const start = performance.now();
    let frame: number;
    const tick = (now: number) => {
      const cycles = reduced.matches ? 4 : Math.min(4, (now - start) / 560);
      const open = 0.5 + 0.5 * Math.cos(2 * Math.PI * cycles);
      drawTape(screen, stock, mouth, undefined, 1, 0, open, 0);
      if (cycles < 4) frame = requestAnimationFrame(tick);
    };
    tick(start);
    return () => cancelAnimationFrame(frame);
  }, [stock, mouth]);

  return <figure className="mouth-preview">
    <canvas ref={canvas} width="384" height="216" role="img" aria-label="The mouth at the marked position" />
    <figcaption>Tape preview</figcaption>
  </figure>;
}
