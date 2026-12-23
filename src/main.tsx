import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { ConvexProvider, ConvexReactClient } from "convex/react";

const Lab = import.meta.env.DEV && window.location.pathname === "/lab"
  ? lazy(() => import("./TapeLab"))
  : null;

function App() {
  if (Lab) return <Suspense fallback={null}><Lab /></Suspense>;
  return (
    <main>
      <h1>Ransom</h1>
      <p>This is a game. We accept chores only.</p>
    </main>
  );
}

const url = import.meta.env.VITE_CONVEX_URL;
const client = url ? new ConvexReactClient(url) : null;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {client ? (
      <ConvexProvider client={client}>
        <App />
      </ConvexProvider>
    ) : (
      <App />
    )}
  </StrictMode>,
);
