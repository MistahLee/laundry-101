import type { BookingJson, ScheduleJson } from "../../src/contract";

const network = "We couldn't reach the signup service. Please try again.";

export async function getSchedule(token?: string): Promise<ScheduleJson> {
  const url = token ? `/api/slots?token=${encodeURIComponent(token)}` : "/api/slots";
  const response = await fetch(url);
  if (!response.ok) throw new Error("slots");
  return (await response.json()) as ScheduleJson;
}

export async function getBooking(token: string): Promise<BookingJson> {
  const response = await fetch(`/api/bookings/${encodeURIComponent(token)}`);
  if (!response.ok) throw new Error(response.status === 404 ? "missing" : "booking");
  return (await response.json()) as BookingJson;
}

export async function submitBooking(input: {
  name: string;
  slotIso: string;
  phone?: string;
  website: string;
  token?: string;
}): Promise<{ ok: true; booking: BookingJson } | { ok: false; status: number; error: string }> {
  let response: Response;
  try {
    response = await fetch("/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch {
    return { ok: false, status: 0, error: network };
  }
  const data = (await response.json().catch(() => ({}))) as { error?: unknown };
  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      error: typeof data.error === "string" ? data.error : "Something went wrong. Please try again.",
    };
  }
  return { ok: true, booking: data as BookingJson };
}
