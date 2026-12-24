import "./site.css";
import { Component, lazy, StrictMode, Suspense, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { ConvexProvider, ConvexReactClient, useConvexConnectionState } from "convex/react";
import { CasePage } from "./CasePage";
import { Home } from "./Home";
import { Papers } from "./Endings";
import { Notice } from "./Notice";

const Lab = import.meta.env.DEV && window.location.pathname === "/lab"
  ? lazy(() => import("./TapeLab"))
  : null;
document.body.className = "game";

const url = import.meta.env.VITE_CONVEX_URL;
const client = url && !Lab ? new ConvexReactClient(url) : null;

class ErrorScreen extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <Notice heading="We lost the signal." text="Reload to try the connection again." retry /> : this.props.children;
  }
}

function Site() {
  const { isWebSocketConnected, hasEverConnected } = useConvexConnectionState();
  const [online, setOnline] = useState(navigator.onLine);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    const wait = window.setTimeout(() => setSlow(true), 6000);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      clearTimeout(wait);
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const connected = online && isWebSocketConnected;
  const [, route, code, extra] = window.location.pathname.split("/");
  let page;
  if (!route) page = <Home connected={connected} />;
  else if (route === "ended") page = <Notice heading="Case ended." text="Your case and photos have been deleted." />;
  else if (route === "case" && code && !extra) page = <CasePage viewToken={code} connected={connected} />;
  else if (route === "papers" && code && !extra) page = <Papers shareToken={code} />;
  else page = <Notice heading="That link has expired." text="Check the link or start a fresh case." />;

  return <>
    {!connected && (!online || hasEverConnected || slow) &&
      <div className="offline" role="status">{online ? "Reconnecting…" : "You’re offline."} Live updates and actions will resume when connected.</div>}
    {page}
  </>;
}

// The offers' narrow type shares one preloaded file with the body text.
// Resolve its metrics before mounting to avoid moving a button under a tap.
await document.fonts.load("500 17px Archivo").catch(() => undefined);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {Lab ? <Suspense fallback={null}><Lab /></Suspense> : <div className="site">
      <ErrorScreen>
        {client ? <ConvexProvider client={client}><Site /></ConvexProvider>
          : <Notice heading="The line is down." text="The game server isn’t configured. Please try again later." retry />}
      </ErrorScreen>
    </div>}
  </StrictMode>,
);
