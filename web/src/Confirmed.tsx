import { useEffect, useState } from "react";
import type { BookingJson } from "../../src/contract";
import { getBooking } from "./api";
import { rememberBooking } from "./memory";

export function Confirmed({ token, fresh }: { token: string; fresh: BookingJson | null }) {
  const [booking, setBooking] = useState<BookingJson | null>(fresh?.token === token ? fresh : null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (fresh?.token === token) {
      setBooking(fresh);
      setError(null);
      return;
    }
    let cancel = false;
    setBooking(null);
    getBooking(token)
      .then((data) => {
        if (!cancel) setBooking(data);
      })
      .catch(() => {
        if (!cancel) setError("We couldn't find that signup.");
      });
    return () => {
      cancel = true;
    };
  }, [token, fresh]);

  useEffect(() => {
    if (booking) rememberBooking(booking);
  }, [booking]);

  if (error) {
    return (
      <div className="sheet-body">
        <h1 id="page-title" tabIndex={-1}>You're enrolled</h1>
        <p className="error" role="alert">{error}</p>
        <a className="button" href="/schedule">Pick a time</a>
      </div>
    );
  }

  if (!booking) {
    return (
      <div className="sheet-body">
        <h1 id="page-title" tabIndex={-1}>You're enrolled</h1>
        <p role="status">Loading your signup…</p>
      </div>
    );
  }

  return (
    <div className="sheet-body">
      <p className="eyebrow">Macdonald household · Roswell, Georgia</p>
      <p className="kicker">Laundry 101</p>
      <h1 id="page-title" tabIndex={-1}>You're enrolled</h1>
      <p className="enrolled-name">{booking.name}</p>
      <p className="enrolled-time">{booking.slot}</p>
      <p>Fifteen minutes at the Macdonald household in Roswell.</p>
      {booking.phone ? (
        <p>Lee will confirm by text.</p>
      ) : (
        <p>You didn't leave a number, so Lee may not be able to text. Your time is still held. Use Change time if you'd like to add one.</p>
      )}
      <div className="stack">
        <a className="button" href={`/api/bookings/${encodeURIComponent(booking.token)}/laundry-101.ics`}>Add to calendar</a>
        <a className="button button-secondary" href={`/schedule?token=${encodeURIComponent(booking.token)}`}>Change time</a>
        <a className="quiet-link" href="/">Back to the invitation</a>
      </div>
    </div>
  );
}
