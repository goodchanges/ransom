import { Icon, Logo } from "./Art";

export function Notice({ heading, text, retry, loading }: {
  heading: string; text?: string; retry?: boolean; loading?: boolean;
}) {
  return <>
    <header className="site-head"><Logo /></header>
    <main className="notice-sheet sheet" role="status">
      <h1>{heading}</h1>
      {text && <p>{text}</p>}
      {!loading && (retry
        ? <button className="action" onClick={() => window.location.reload()}>Reload</button>
        : <a className="action" href="/">Pick a toy <Icon name="arrow" /></a>)}
    </main>
  </>;
}
