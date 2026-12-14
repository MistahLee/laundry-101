import { describe, expect, it } from "vitest";
import { formatPhoneDisplay, isUuid, normalizePhone, sanitizeName } from "../src/validate.js";

describe("names", () => {
  it("accepts household names and strips surrounding space", () => {
    expect(sanitizeName("  April  ")).toBe("April");
    expect(sanitizeName("Mary-Jane")).toBe("Mary-Jane");
    expect(sanitizeName("O'Brien")).toBe("O'Brien");
    expect(sanitizeName("José")).toBe("José");
    expect(sanitizeName("April\nLee")).toBe("April Lee");
  });

  it("rejects empty, oversized, and unsafe names", () => {
    expect(sanitizeName("")).toBeNull();
    expect(sanitizeName("   ")).toBeNull();
    expect(sanitizeName("A".repeat(61))).toBeNull();
    expect(sanitizeName("<script>")).toBeNull();
    expect(sanitizeName("Robert'); DROP TABLE bookings;--")).toBeNull();
    expect(sanitizeName(12)).toBeNull();
  });
});

describe("phone numbers", () => {
  it("accepts a blank value and common US formats", () => {
    expect(normalizePhone(undefined)).toEqual({ ok: true });
    expect(normalizePhone("")).toEqual({ ok: true });
    expect(normalizePhone("   ")).toEqual({ ok: true });
    expect(normalizePhone("4045550199")).toEqual({ ok: true, phone: "+14045550199" });
    expect(normalizePhone("(404) 555-0199")).toEqual({ ok: true, phone: "+14045550199" });
    expect(normalizePhone("+1 404 555 0199")).toEqual({ ok: true, phone: "+14045550199" });
    expect(formatPhoneDisplay("+14045550199")).toBe("(404) 555-0199");
  });

  it("rejects numbers that are not a US mobile number", () => {
    expect(normalizePhone("123")).toEqual({ ok: false });
    expect(normalizePhone("555-0199")).toEqual({ ok: false });
    expect(normalizePhone("call me")).toEqual({ ok: false });
    expect(normalizePhone("000-555-0199")).toEqual({ ok: false });
    expect(normalizePhone("404-155-0199")).toEqual({ ok: false });
    expect(normalizePhone("404-555-0199 ext 2")).toEqual({ ok: false });
  });
});

describe("signup tokens", () => {
  it("accepts uuid version 4 and rejects anything else", () => {
    expect(isUuid(crypto.randomUUID())).toBe(true);
    expect(isUuid("not-a-token")).toBe(false);
    expect(isUuid("11111111-1111-4111-8111-111111111111")).toBe(true);
  });
});
