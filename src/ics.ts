import { placeLine } from "./display.js";
import { icsUtc } from "./time.js";

function icsEscape(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

/** Stable calendar id that is not the manage token. */
export async function calendarUid(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`laundry-101:${token}`));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function buildIcs(input: {
  token: string;
  name: string;
  slotIso: string;
  durationMinutes: number;
  now: Date;
  hostName: string;
  placeName: string;
  placeDetail: string;
}): Promise<string> {
  const start = new Date(input.slotIso).getTime();
  if (Number.isNaN(start)) throw new Error("The lesson time could not be added to a calendar.");
  const end = start + input.durationMinutes * 60_000;
  const place = placeLine(input.placeName, input.placeDetail);
  const uid = await calendarUid(input.token);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Laundry 101//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}@laundry-101`,
    `DTSTAMP:${icsUtc(input.now.getTime())}`,
    `DTSTART:${icsUtc(start)}`,
    `DTEND:${icsUtc(end)}`,
    `SUMMARY:${icsEscape(`Laundry 101 with ${input.hostName}`)}`,
    `DESCRIPTION:${icsEscape(`15-minute laundry lesson with ${input.hostName} at ${place}. Guest: ${input.name}`)}`,
    `LOCATION:${icsEscape(place)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `${lines.join("\r\n")}\r\n`;
}
