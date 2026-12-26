import { describe, expect, it } from "vitest";
import { ConfigError, parseConfig } from "../src/config.js";

describe("session config", () => {
  it("defaults to the December lessons and the household names", () => {
    expect(parseConfig({})).toMatchObject({
      dates: ["2026-12-09", "2026-12-10"],
      start: "09:00",
      end: "19:45",
      intervalMinutes: 15,
      timeZone: "America/New_York",
      quickNames: ["Alex", "Jordan", "Riley", "Casey"],
      hostName: "Alex",
      placeName: "the household",
      placeDetail: "",
    });
  });

  it("accepts a place detail and rejects markup in one", () => {
    expect(parseConfig({ PLACE_DETAIL: "Example City" }).placeDetail).toBe("Example City");
    expect(parseConfig({ PLACE_DETAIL: "" }).placeDetail).toBe("");
    expect(() => parseConfig({ PLACE_DETAIL: "<script>" })).toThrow(ConfigError);
    expect(() => parseConfig({ HOST_NAME: "<script>" })).toThrow(ConfigError);
  });

  it("accepts a rescheduled date list", () => {
    expect(parseConfig({ SESSION_DATES: "2026-12-16" }).dates).toEqual(["2026-12-16"]);
  });

  it("rejects dates and names that would produce a bad schedule", () => {
    expect(() => parseConfig({ SESSION_DATES: "2026-02-31" })).toThrow(ConfigError);
    expect(() => parseConfig({ SESSION_TIMEZONE: "Mars/Base" })).toThrow(ConfigError);
    expect(() => parseConfig({ SESSION_START: "20:00", SESSION_END: "09:00" })).toThrow(ConfigError);
    expect(() => parseConfig({ QUICK_NAMES: "Alex,<script>" })).toThrow(ConfigError);
    expect(() => parseConfig({ SESSION_INTERVAL_MINUTES: "0" })).toThrow(ConfigError);
  });
});
