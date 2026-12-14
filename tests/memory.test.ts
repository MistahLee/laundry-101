// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import {
  MEMORY_KEY,
  clearRemembered,
  forgetRememberedToken,
  readRemembered,
  rememberBooking,
} from "../web/src/memory";

const token = "11111111-1111-4111-8111-111111111111";

describe("on-device memory", () => {
  beforeEach(() => window.localStorage.clear());

  it("stores and reads token, name, and phone under one versioned key", () => {
    rememberBooking({ token, name: "April", phone: "+14045550199" });
    expect(MEMORY_KEY).toBe("laundry101.me.v1");
    expect(JSON.parse(window.localStorage.getItem(MEMORY_KEY) ?? "null")).toEqual({
      token,
      name: "April",
      phone: "+14045550199",
    });
    expect(readRemembered()).toEqual({ token, name: "April", phone: "+14045550199" });
  });

  it("stores a missing phone as null", () => {
    rememberBooking({ token, name: "Lee", phone: null });
    expect(readRemembered()).toEqual({ token, name: "Lee", phone: null });
  });

  it("drops only the token when the booking is gone, keeping name and phone", () => {
    rememberBooking({ token, name: "Reta", phone: "+14045550100" });
    forgetRememberedToken();
    expect(readRemembered()).toEqual({ token: null, name: "Reta", phone: "+14045550100" });
  });

  it("clears everything", () => {
    rememberBooking({ token, name: "Ethan", phone: null });
    clearRemembered();
    expect(readRemembered()).toBeNull();
  });

  it("ignores corrupt or nameless data and unavailable storage", () => {
    window.localStorage.setItem(MEMORY_KEY, "{not json");
    expect(readRemembered()).toBeNull();
    window.localStorage.setItem(MEMORY_KEY, JSON.stringify({ token }));
    expect(readRemembered()).toBeNull();
    expect(readRemembered(null)).toBeNull();
    expect(() => rememberBooking({ token, name: "Lee", phone: null }, null)).not.toThrow();
  });
});
