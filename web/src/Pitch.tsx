import { useEffect, useState } from "react";
import type { BookingJson } from "../../src/contract";
import type { ScheduleJson } from "../../src/contract";
import { getBooking, getSchedule } from "./api";
import { branding } from "./branding";
import { forgetRememberedToken, readRemembered } from "./memory";

const topics = [
  "Loading and sorting",
  "Choosing a cycle",
  "Cleaning the lint filter",
  "Keeping the washer fresh",
  "Quick questions",
];

export function Pitch() {
  const [schedule, setSchedule] = useState<ScheduleJson | null>(null);
  const [mine, setMine] = useState<BookingJson | null>(null);

  useEffect(() => {
    const stored = readRemembered();
    if (!stored?.token) return;
    let cancel = false;
    getBooking(stored.token)
      .then((booking) => {
        if (!cancel) setMine(booking);
      })
      .catch((error: unknown) => {
        if (cancel) return;
        if (error instanceof Error && error.message === "missing") forgetRememberedToken();
      });
    return () => {
      cancel = true;
    };
  }, []);

  useEffect(() => {
    let cancel = false;
    getSchedule()
      .then((data) => {
        if (!cancel) setSchedule(data);
      })
      .catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, []);

  const copy = branding(schedule);

  return (
    <div className="sheet-body">
      {mine && (
        <section className="welcome-back" aria-labelledby="welcome-back-title">
          <h2 id="welcome-back-title" className="welcome-back-title">Welcome back, {mine.name}</h2>
          <p className="welcome-back-slot">You're booked for <strong>{mine.slot}</strong>.</p>
          <div className="welcome-back-actions">
            <a className="button" href={`/booked/${encodeURIComponent(mine.token)}`}>View or manage</a>
            <a className="button button-secondary" href={`/schedule?token=${encodeURIComponent(mine.token)}`}>Change the time</a>
          </div>
        </section>
      )}
      <p className="eyebrow">{copy.eyebrow}</p>
      <p className="kicker">Laundry 101</p>
      <h1 id="page-title" tabIndex={-1}>You're invited</h1>
      <p className="lede">
        {copy.hostName} is teaching a 15-minute lesson on the washer and dryer.
        It will be at {copy.placeName}, one person at a time, at the machines.
      </p>
      <h2>What we'll cover</h2>
      <ul className="topics">
        {topics.map((topic) => (
          <li key={topic}>{topic}</li>
        ))}
      </ul>
      <p>
        {schedule
          ? `Sessions are on ${schedule.datesLabel}, ${schedule.hoursLabel}.`
          : "Each session is 15 minutes. Times are Eastern."}
      </p>
      <p>After you sign up, {copy.hostName} will confirm by text.</p>
      <a className="button" href="/schedule">Pick a time</a>
    </div>
  );
}
