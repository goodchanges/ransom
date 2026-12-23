import { useAction } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { api } from "../convex/_generated/api";

// Estimate the instant of the server reading at the midpoint of the round trip.
// Both browser timestamps and every subsequent tick use performance.now().
export function caseClock(server: number, sent: number, received: number) {
  const midpoint = (sent + received) / 2;
  return (tick: number) => server + (tick - midpoint);
}

export function useCaseClock(connected: boolean): number | undefined {
  const sample = useAction(api.clock.now);
  const read = useRef<ReturnType<typeof caseClock> | undefined>(undefined);
  const [now, setNow] = useState<number>();

  useEffect(() => {
    // Keep counting from the previous reading during a connection loss.
    const tick = () => {
      if (read.current) setNow(read.current(performance.now()));
    };
    const interval = window.setInterval(tick, 200);
    let timer: number;
    let generation = 0;

    async function sync() {
      const request = ++generation;
      window.clearTimeout(timer);
      if (!connected || document.hidden) return;

      // A delayed or failed request gets another chance, without displacing
      // a newer reading on reconnect or after the tab regains visibility.
      timer = window.setTimeout(sync, 5000);
      const sent = performance.now();
      try {
        const server = await sample({});
        const received = performance.now();
        if (request !== generation || received - sent > 2000) return;
        read.current = caseClock(server, sent, received);
        tick();
        window.clearTimeout(timer);
        timer = window.setTimeout(sync, 30_000);
      } catch {
        // The retry above is already scheduled.
      }
    }

    void sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      generation++;
      document.removeEventListener("visibilitychange", sync);
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, [connected, sample]);

  return now;
}
