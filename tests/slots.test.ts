import { describe, expect, it } from "vitest";
import { parseConfig } from "../src/config.js";
import { buildSchedule, generateSlots, periodForHour } from "../src/slots.js";

const config = parseConfig({});

describe("lesson slots", () => {
  const slots = generateSlots(config);
  const wednesday = slots.filter((slot) => slot.date === "2026-12-09");

  it("covers 9:00 AM through 7:45 PM Eastern every 15 minutes on each configured day", () => {
    expect(wednesday).toHaveLength(44);
    expect(slots).toHaveLength(88);
    expect(wednesday[0]).toMatchObject({
      label: "9:00 AM",
      fullLabel: "Wed Dec 9, 9:00 AM ET",
      slotIso: "2026-12-09T09:00:00-05:00",
      period: "morning",
    });
    expect(wednesday.at(-1)).toMatchObject({
      label: "7:45 PM",
      fullLabel: "Wed Dec 9, 7:45 PM ET",
      slotIso: "2026-12-09T19:45:00-05:00",
      period: "evening",
    });
    expect(wednesday.map((slot) => slot.label)).not.toContain("8:45 AM");
    expect(wednesday.map((slot) => slot.label)).not.toContain("8:00 PM");
    expect(wednesday.filter((slot) => slot.period === "morning")).toHaveLength(12);
    expect(wednesday.filter((slot) => slot.period === "afternoon")).toHaveLength(20);
    expect(wednesday.filter((slot) => slot.period === "evening")).toHaveLength(12);
    expect(slots.find((slot) => slot.fullLabel === "Thu Dec 10, 3:15 PM ET")?.slotIso).toBe("2026-12-10T15:15:00-05:00");
  });

  it("uses the July daylight-saving offset when the dates are in summer", () => {
    const summer = generateSlots({ ...config, dates: ["2026-07-15"] });
    expect(summer[0]?.slotIso).toBe("2026-07-15T09:00:00-04:00");
    expect(summer[0]?.fullLabel).toBe("Wed Jul 15, 9:00 AM ET");
  });

  it("skips clock times that do not exist on the spring-forward morning", () => {
    const changeover = generateSlots({
      ...config,
      dates: ["2026-03-08"],
      start: "01:00",
      end: "03:00",
      intervalMinutes: 30,
    });
    expect(changeover.map((slot) => slot.label)).toEqual(["1:00 AM", "1:30 AM", "3:00 AM"]);
    expect(changeover[0]?.slotIso).toBe("2026-03-08T01:00:00-05:00");
    expect(changeover.at(-1)?.slotIso).toBe("2026-03-08T03:00:00-04:00");
  });

  it("emits the earlier instant once when the fall clock repeats", () => {
    const changeover = generateSlots({
      ...config,
      dates: ["2026-11-01"],
      start: "01:00",
      end: "02:00",
      intervalMinutes: 30,
    });
    expect(changeover.map((slot) => slot.slotIso)).toEqual([
      "2026-11-01T01:00:00-04:00",
      "2026-11-01T01:30:00-04:00",
      "2026-11-01T02:00:00-05:00",
    ]);
  });

  it("names the hours after the configured time zone", () => {
    const london = buildSchedule({ ...config, timeZone: "Europe/London", dates: ["2026-12-09"] }, 0, []);
    expect(london.hoursLabel).toBe("9:00 AM to 7:45 PM Europe/London");
  });

  it("treats a slot as past once its Eastern start time has arrived", () => {
    const nine = wednesday[0];
    if (!nine) throw new Error("missing 9:00 AM");
    const atStart = buildSchedule(config, nine.startUtcMs, []);
    const justBefore = buildSchedule(config, nine.startUtcMs - 1, [nine.slotIso]);
    const atStartNine = atStart.days[0]?.slots[0];
    const beforeNine = justBefore.days[0]?.slots[0];
    const later = atStart.days[0]?.slots[1];
    expect(atStartNine?.status).toBe("past");
    expect(beforeNine?.status).toBe("taken");
    expect(later?.status).toBe("open");
    expect(atStart.days[1]?.slots[0]?.status).toBe("open");
    expect(atStart.datesLabel).toBe("Wednesday, December 9 and Thursday, December 10, 2026");
    expect(atStart.hoursLabel).toBe("9:00 AM to 7:45 PM Eastern");
    expect(atStart.quickNames).toEqual(["Alex", "Jordan", "Riley", "Casey"]);
    expect(atStart.hostName).toBe("Alex");
    expect(atStart.placeName).toBe("the household");
    expect(atStart.placeDetail).toBe("");
  });

  it("assigns morning, afternoon, and evening from the hour", () => {
    expect(periodForHour(9)).toBe("morning");
    expect(periodForHour(11)).toBe("morning");
    expect(periodForHour(12)).toBe("afternoon");
    expect(periodForHour(16)).toBe("afternoon");
    expect(periodForHour(17)).toBe("evening");
  });
});
