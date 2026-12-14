import { useEffect, useRef, useState, type MouseEvent } from "react";
import type { BookingJson } from "../../src/contract";
import { Confirmed } from "./Confirmed";
import { Pitch } from "./Pitch";
import { parseRoute } from "./route";
import { Schedule } from "./Schedule";

const titles = {
  pitch: "You're invited · Laundry 101",
  schedule: "Pick a time · Laundry 101",
  confirmed: "You're enrolled · Laundry 101",
  missing: "Laundry 101",
} as const;

export function App() {
  const [href, setHref] = useState(() => `${window.location.pathname}${window.location.search}`);
  const [fresh, setFresh] = useState<BookingJson | null>(null);
  const first = useRef(true);
  const route = parseRoute(href);

  useEffect(() => {
    const onPop = () => setHref(`${window.location.pathname}${window.location.search}`);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    document.title = titles[route.name];
    if (first.current) {
      first.current = false;
      return;
    }
    document.getElementById("page-title")?.focus();
  }, [href, route.name]);

  function go(to: string) {
    window.history.pushState({}, "", to);
    setHref(`${window.location.pathname}${window.location.search}`);
  }

  function onClickCapture(event: MouseEvent<HTMLElement>) {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const anchor = target.closest("a");
    if (!anchor) return;
    const link = anchor.getAttribute("href");
    if (!link?.startsWith("/") || link.startsWith("/api/") || anchor.getAttribute("target") === "_blank") return;
    event.preventDefault();
    go(link);
  }

  return (
    <div className="sheet" onClickCapture={onClickCapture}>
      <a className="skip" href="#main">Skip to content</a>
      <main id="main">
        {route.name === "pitch" && <Pitch />}
        {route.name === "schedule" && (
          <Schedule
            token={route.token}
            onBooked={(booking) => {
              setFresh(booking);
              go(`/booked/${booking.token}`);
            }}
          />
        )}
        {route.name === "confirmed" && <Confirmed token={route.token} fresh={fresh} />}
        {route.name === "missing" && <Missing />}
      </main>
    </div>
  );
}

function Missing() {
  return (
    <div className="sheet-body">
      <h1 id="page-title" tabIndex={-1}>That page isn't here</h1>
      <p>The invitation is still up.</p>
      <a className="button" href="/">Back to the invitation</a>
    </div>
  );
}
