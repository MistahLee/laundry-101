import { describe, expect, it } from "vitest";
import { formatClock, labelFromSlotIso, timeZoneOffsetMinutes, zonedWallToUtc } from "../src/time.js";

describe("Eastern time", () => {
  it("uses a -05:00 offset in December and -04:00 in July", () => {
    expect(timeZoneOffsetMinutes(new Date("2026-12-09T20:15:00.000Z"), "America/New_York")).toBe(-300);
    expect(timeZoneOffsetMinutes(new Date("2026-07-15T13:00:00.000Z"), "America/New_York")).toBe(-240);
  });

  it("keeps the offset across Eastern midnight", () => {
    expect(timeZoneOffsetMinutes(new Date("2026-12-10T04:30:00.000Z"), "America/New_York")).toBe(-300);
    expect(timeZoneOffsetMinutes(new Date("2026-12-10T05:00:00.000Z"), "America/New_York")).toBe(-300);
  });

  it("converts a wall time to the matching UTC instant", () => {
    const winter = zonedWallToUtc(2026, 12, 9, 15, 15, "America/New_York");
    expect(winter).toEqual({ utcMs: Date.parse("2026-12-09T20:15:00.000Z"), offsetMinutes: -300 });
    const summer = zonedWallToUtc(2026, 7, 15, 9, 0, "America/New_York");
    expect(summer).toEqual({ utcMs: Date.parse("2026-07-15T13:00:00.000Z"), offsetMinutes: -240 });
  });

  it("returns null for a clock time that falls in the spring-forward gap", () => {
    expect(zonedWallToUtc(2026, 3, 8, 2, 30, "America/New_York")).toBeNull();
  });

  it("uses the earlier instant when a fall-back clock time happens twice", () => {
    expect(zonedWallToUtc(2026, 11, 1, 1, 30, "America/New_York")).toEqual({
      utcMs: Date.parse("2026-11-01T05:30:00.000Z"),
      offsetMinutes: -240,
    });
  });

  it("formats clock labels and parses stored slot strings", () => {
    expect(formatClock(0, 0)).toBe("12:00 AM");
    expect(formatClock(9, 5)).toBe("9:05 AM");
    expect(formatClock(12, 0)).toBe("12:00 PM");
    expect(formatClock(19, 45)).toBe("7:45 PM");
    expect(labelFromSlotIso("2026-12-09T15:15:00-05:00")).toBe("Wed Dec 9, 3:15 PM ET");
  });
});
