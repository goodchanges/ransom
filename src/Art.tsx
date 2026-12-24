import { useId } from "react";

export function Logo() {
  return <a href="/" className="brand" aria-label="Ransom home">
    <img src="/bandit.svg" alt="" width="42" height="39" />Ransom
  </a>;
}

// Coordinates are in the original 1280 × 720 sample photographs. Keep the
// straight scissor cuts and their white bevels, including the uneven edges.
const cuts: Record<string, { box: string; points: string }> = {
  "/samples/toy-2.jpg": {
    box: "326 26 622 690",
    points: "445,60 560,38 640,55 725,38 840,75 842,180 800,215 775,295 850,345 935,520 925,700 585,700 380,695 370,560 340,520 400,380 520,295 480,200 438,150",
  },
  "/samples/toy-1.jpg": {
    box: "464 38 412 656",
    points: "615,50 665,50 672,118 722,130 735,215 715,265 800,280 805,385 855,385 862,480 800,490 795,555 745,555 735,590 765,660 755,680 515,682 512,640 550,590 552,530 535,555 482,552 478,285 560,262 545,220 548,165 570,125 608,120",
  },
  "/samples/toy-3.jpg": {
    box: "514 34 260 670",
    points: "580,50 700,48 702,150 695,220 755,240 750,470 700,478 698,605 738,625 735,690 545,690 543,625 585,605 580,478 532,465 530,240 590,225 578,150",
  },
};

export function ToyCut({ src, name }: { src: string; name: string }) {
  const clip = useId();
  const cut = cuts[src];
  if (!cut) return <img className="toy-photo" src={src} alt={name} />;
  return <svg className="cut" viewBox={cut.box} role="img" aria-label={name}>
    <defs><clipPath id={clip}><polygon points={cut.points} /></clipPath></defs>
    <polygon points={cut.points} fill="white" stroke="white" strokeWidth="20" strokeLinejoin="bevel" />
    <image href={src} width="1280" height="720" clipPath={`url(#${clip})`} />
  </svg>;
}

export function ToyOutline() {
  return <svg viewBox="0 0 120 170" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3" strokeDasharray="9 7">
    <path d="M22 34Q8 8 32 8 44 8 48 18H72Q76 8 88 8 112 8 98 34 108 66 84 78 114 92 110 138 104 166 60 164 16 166 10 138 6 92 36 78 12 66 22 34Z" />
  </svg>;
}
