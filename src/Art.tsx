const paths = {
  send: "M3 10l18-7-5 18-6-6-5-2-2-3Zm7 5L21 3M10 15v4l3-2",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 4.6 2.5C12 12.3 12 13 12 14m0 3h.01",
  close: "M5 5l14 14M5 19 19 5",
  upload: "M3 15v5h18v-5M12 3v12M6 9l6-6 6 6",
  link: "M8 8l4-4a5 5 0 0 1 7 7l-3 3m0 2-4 4a5 5 0 0 1-7-7l3-3m0 6 8-8",
  clock: "M21 14a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 14V9M9 2h6m-3 0v3m9 0-2 2",
  play: "M6 3l14 9-14 9Z",
  print: "M6 8V3h12v5M6 17H2V8h20v9h-4M6 14h12v7H6zm11-3h1",
  heart: "M12 21C9 18 2 13 2 8a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 5-7 10-10 13Z",
  check: "M3 13l6 6L21 5",
  chat: "M3 4h18v14H9l-6 4ZM7 9h10M7 13h6",
  scissors: "M7 8a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM7 16a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM7 9l15 10M7 15 22 5",
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg className="icon" viewBox="0 0 24 24" fill={name === "play" ? "currentColor" : "none"}
    stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>;
}

export function Logo() {
  return <a href="/" className="brand" aria-label="Ransom home">
    <img src="/bandit.svg" alt="" width="52" height="50" />
    <span className="scraps" aria-hidden="true">{Array.from("RANSOM", c => <b key={c}>{c}</b>)}</span>
  </a>;
}

export function Cassette() {
  return <svg className="cassette-icon" viewBox="0 0 41 27" aria-hidden="true">
    <path fill="currentColor" d="M0 1 40 0l1 26L0 27Z" />
    <path fill="var(--paper)" d="M4 4h33v14H4zM9 25l2-5h19l2 5Z" />
    <path fill="currentColor" d="M12 7h17a4 4 0 0 1 0 8H12a4 4 0 0 1 0-8" />
    <g fill="var(--paper)"><circle cx="12" cy="11" r="2.5"/><circle cx="29" cy="11" r="2.5"/></g>
  </svg>;
}

export function TapeLabel({ number, name, sample }: { number: number; name: string; sample: boolean }) {
  return <div className="film-label"><Cassette /><strong>Tape 0{number}</strong><span>{name}</span>
    {sample && <small>AI-made sample</small>}</div>;
}

export function Underline() {
  return <svg className="underline" viewBox="0 0 288 24" preserveAspectRatio="none" aria-hidden="true">
    <path d="M4 17Q103-3 282 8Q136 8 54 21" fill="none" stroke="var(--red)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}
