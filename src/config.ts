import { sanitizeName, sanitizePlace } from "./validate.js";
import { isRealDate, isValidTimeZone, parseClock } from "./time.js";

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

/** Sample household used when the owner has not set his own values. */
export const DEFAULT_QUICK_NAMES = ["Alex", "Jordan", "Riley", "Casey"];
export const DEFAULT_HOST_NAME = "Alex";
export const DEFAULT_PLACE_NAME = "the household";
export const DEFAULT_PLACE_DETAIL = "";

export type AppConfig = {
  dates: string[];
  start: string;
  end: string;
  intervalMinutes: number;
  timeZone: string;
  quickNames: string[];
  hostName: string;
  placeName: string;
  placeDetail: string;
};

export type EnvMap = Record<string, string | number | undefined>;

function requiredString(env: EnvMap, key: string, fallback: string): string {
  const value = env[key];
  if (value == null) return fallback;
  const text = String(value).trim();
  if (!text) throw new ConfigError(`${key} is empty.`);
  return text;
}

export function parseConfig(env: EnvMap = {}): AppConfig {
  const timeZone = requiredString(env, "SESSION_TIMEZONE", "America/New_York");
  if (!isValidTimeZone(timeZone)) throw new ConfigError(`SESSION_TIMEZONE is not a known time zone: ${timeZone}`);

  const start = requiredString(env, "SESSION_START", "09:00");
  const end = requiredString(env, "SESSION_END", "19:45");
  const startClock = parseClock(start);
  const endClock = parseClock(end);
  if (!startClock || !endClock) throw new ConfigError("SESSION_START and SESSION_END must be HH:MM in 24-hour time.");
  const startMinutes = startClock.hour * 60 + startClock.minute;
  const endMinutes = endClock.hour * 60 + endClock.minute;
  if (startMinutes >= endMinutes) throw new ConfigError("SESSION_START must be earlier than SESSION_END.");

  const interval = Number(requiredString(env, "SESSION_INTERVAL_MINUTES", "15"));
  if (!Number.isInteger(interval) || interval < 5 || interval > 60) {
    throw new ConfigError("SESSION_INTERVAL_MINUTES must be a whole number from 5 to 60.");
  }

  const dates = requiredString(env, "SESSION_DATES", "2026-12-09,2026-12-10")
    .split(",")
    .map((date) => date.trim())
    .filter(Boolean);
  if (dates.length === 0 || dates.length > 14) throw new ConfigError("SESSION_DATES needs between 1 and 14 dates.");
  if (new Set(dates).size !== dates.length) throw new ConfigError("SESSION_DATES contains a duplicate.");
  for (const date of dates) {
    if (!isRealDate(date)) throw new ConfigError(`SESSION_DATES has an invalid date: ${date}`);
  }

  const quickParts = requiredString(env, "QUICK_NAMES", DEFAULT_QUICK_NAMES.join(","))
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  const quickNames = quickParts.map((name) => sanitizeName(name)).filter((name): name is string => Boolean(name));
  if (quickNames.length !== quickParts.length) throw new ConfigError("QUICK_NAMES contains a name that is not allowed.");
  if (quickNames.length < 1 || quickNames.length > 8) throw new ConfigError("QUICK_NAMES needs between 1 and 8 names.");
  if (new Set(quickNames).size !== quickNames.length) throw new ConfigError("QUICK_NAMES contains a duplicate.");

  const hostName = sanitizeName(requiredString(env, "HOST_NAME", DEFAULT_HOST_NAME));
  if (!hostName) throw new ConfigError("HOST_NAME is not a usable name.");
  const placeName = sanitizePlace(requiredString(env, "PLACE_NAME", DEFAULT_PLACE_NAME));
  if (!placeName) throw new ConfigError("PLACE_NAME is not a usable place name.");

  const placeDetailRaw = env.PLACE_DETAIL == null ? DEFAULT_PLACE_DETAIL : String(env.PLACE_DETAIL).trim();
  let placeDetail = "";
  if (placeDetailRaw) {
    const parsed = sanitizePlace(placeDetailRaw);
    if (!parsed) throw new ConfigError("PLACE_DETAIL is not a usable place name.");
    placeDetail = parsed;
  }

  return { dates, start, end, intervalMinutes: interval, timeZone, quickNames, hostName, placeName, placeDetail };
}
