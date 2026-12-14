import { describe, expect, it } from "vitest";
import { buildIcs } from "../src/ics.js";

describe("calendar file", () => {
  it("describes a 15-minute Eastern lesson in UTC", () => {
    const ics = buildIcs({
      token: "11111111-1111-4111-8111-111111111111",
      name: "April, Jr.",
      slotIso: "2026-12-09T15:15:00-05:00",
      durationMinutes: 15,
      now: new Date("2026-12-08T16:00:00.000Z"),
    });
    expect(ics).toContain("DTSTART:20261209T201500Z");
    expect(ics).toContain("DTEND:20261209T203000Z");
    expect(ics).toContain("SUMMARY:Laundry 101 with Lee Macdonald");
    expect(ics).toContain("Guest: April\\, Jr.");
    expect(ics).toContain("LOCATION:Macdonald household\\, Roswell\\, GA");
    expect(ics.endsWith("\r\n")).toBe(true);
    expect(ics).not.toContain("+1404");
  });
});
