import { icsUtc } from "./time.js";

function icsEscape(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

export function buildIcs(input: { token: string; name: string; slotIso: string; durationMinutes: number; now: Date }): string {
  const start = new Date(input.slotIso).getTime();
  if (Number.isNaN(start)) throw new Error("The lesson time could not be added to a calendar.");
  const end = start + input.durationMinutes * 60_000;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Macdonald household//Laundry 101//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${input.token}@laundry-101`,
    `DTSTAMP:${icsUtc(input.now.getTime())}`,
    `DTSTART:${icsUtc(start)}`,
    `DTEND:${icsUtc(end)}`,
    "SUMMARY:Laundry 101 with Lee Macdonald",
    `DESCRIPTION:${icsEscape(`15-minute laundry lesson with Lee Macdonald at the Macdonald household in Roswell, Georgia. Guest: ${input.name}`)}`,
    "LOCATION:Macdonald household\\, Roswell\\, GA",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `${lines.join("\r\n")}\r\n`;
}
