import type { AppConfig } from "./config.js";
import type { DayJson, Period, ScheduleJson, SlotJson } from "./contract.js";
import { formatClock, formatSlotLabel, formatUtcOffset, longDayLabel, monthShort, parseClock, weekdayShort, zonedWallToUtc } from "./time.js";

export type Slot = {
  date: string;
  dayLabel: string;
  shortDay: string;
  slotIso: string;
  label: string;
  fullLabel: string;
  period: Period;
  startUtcMs: number;
};

export function periodForHour(hour: number): Period {
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return "evening";
}

function zoneLabel(timeZone: string): string {
  return timeZone === "America/New_York" ? "ET" : timeZone;
}

function hoursZoneName(timeZone: string): string {
  return timeZone === "America/New_York" ? "Eastern" : timeZone;
}

export function generateSlots(config: AppConfig): Slot[] {
  const start = parseClock(config.start);
  const end = parseClock(config.end);
  if (!start || !end) throw new Error("Session times are not valid.");
  const startMinutes = start.hour * 60 + start.minute;
  const endMinutes = end.hour * 60 + end.minute;
  const label = zoneLabel(config.timeZone);
  const slots: Slot[] = [];

  for (const date of config.dates) {
    const parts = date.split("-").map(Number);
    const year = parts[0];
    const month = parts[1];
    const day = parts[2];
    if (year == null || month == null || day == null) continue;
    const dayLabel = longDayLabel(year, month, day);
    const shortDay = `${weekdayShort(year, month, day)} ${monthShort(month)} ${day}`;
    for (let minuteOfDay = startMinutes; minuteOfDay <= endMinutes; minuteOfDay += config.intervalMinutes) {
      const hour = Math.floor(minuteOfDay / 60);
      const minute = minuteOfDay % 60;
      const zoned = zonedWallToUtc(year, month, day, hour, minute, config.timeZone);
      if (!zoned) continue;
      const pad = (value: number) => String(value).padStart(2, "0");
      slots.push({
        date,
        dayLabel,
        shortDay,
        slotIso: `${date}T${pad(hour)}:${pad(minute)}:00${formatUtcOffset(zoned.offsetMinutes)}`,
        label: formatClock(hour, minute),
        fullLabel: formatSlotLabel(year, month, day, hour, minute, label),
        period: periodForHour(hour),
        startUtcMs: zoned.utcMs,
      });
    }
  }

  if (slots.length === 0) throw new Error("The session settings did not produce any times.");
  return slots;
}

export function findGeneratedSlot(config: AppConfig, slotIso: string, nowMs: number): Slot | undefined {
  return generateSlots(config).find((slot) => slot.slotIso === slotIso && slot.startUtcMs > nowMs);
}

function joinWithAnd(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items.at(-1)}`;
}

export function formatDatesLabel(dates: string[]): string {
  const parts = dates.map((date) => {
    const [yearText, monthText, dayText] = date.split("-");
    const year = Number(yearText);
    const month = Number(monthText);
    const day = Number(dayText);
    return { year, text: longDayLabel(year, month, day) };
  });
  const years = new Set(parts.map((part) => part.year));
  const joined = joinWithAnd(parts.map((part) => part.text));
  if (years.size === 1) return `${joined}, ${[...years][0]}`;
  return parts.map((part) => `${part.text}, ${part.year}`).join("; ");
}

export function formatHoursLabel(start: string, end: string, zoneName = "Eastern"): string {
  const startClock = parseClock(start);
  const endClock = parseClock(end);
  if (!startClock || !endClock) return `${start} to ${end} ${zoneName}`;
  return `${formatClock(startClock.hour, startClock.minute)} to ${formatClock(endClock.hour, endClock.minute)} ${zoneName}`;
}

export function buildSchedule(config: AppConfig, nowMs: number, taken: Iterable<string>): ScheduleJson {
  const takenSet = new Set(taken);
  const byDate = new Map<string, DayJson>();
  for (const slot of generateSlots(config)) {
    let day = byDate.get(slot.date);
    if (!day) {
      day = { date: slot.date, label: slot.dayLabel, shortLabel: slot.shortDay, slots: [] };
      byDate.set(slot.date, day);
    }
    const status: SlotJson["status"] = slot.startUtcMs <= nowMs ? "past" : takenSet.has(slot.slotIso) ? "taken" : "open";
    day.slots.push({
      slotIso: slot.slotIso,
      label: slot.label,
      fullLabel: slot.fullLabel,
      period: slot.period,
      status,
    });
  }
  return {
    timeZone: config.timeZone,
    datesLabel: formatDatesLabel(config.dates),
    hoursLabel: formatHoursLabel(config.start, config.end, hoursZoneName(config.timeZone)),
    quickNames: config.quickNames,
    hostName: config.hostName,
    placeName: config.placeName,
    placeDetail: config.placeDetail,
    days: [...byDate.values()],
  };
}
