import { describe, expect, it } from "vitest";
import { formatPhoneDisplay, isUuid, normalizePhone, sanitizeName } from "../src/validate.js";

describe("names", () => {
  it("accepts household names and strips surrounding space", () => {
    expect(sanitizeName("  Jordan  ")).toBe("Jordan");
    expect(sanitizeName("Mary-Jane")).toBe("Mary-Jane");
    expect(sanitizeName("O'Brien")).toBe("O'Brien");
    expect(sanitizeName("José")).toBe("José");
    expect(sanitizeName("Jordan\nAlex")).toBe("Jordan Alex");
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
    expect(normalizePhone("2025550148")).toEqual({ ok: true, phone: "+12025550148" });
    expect(normalizePhone("(202) 555-0148")).toEqual({ ok: true, phone: "+12025550148" });
    expect(normalizePhone("+1 202 555 0148")).toEqual({ ok: true, phone: "+12025550148" });
    expect(formatPhoneDisplay("+12025550148")).toBe("(202) 555-0148");
  });

  it("rejects numbers that are not a US mobile number", () => {
    expect(normalizePhone("123")).toEqual({ ok: false });
    expect(normalizePhone("555-0199")).toEqual({ ok: false });
    expect(normalizePhone("call me")).toEqual({ ok: false });
    expect(normalizePhone("000-555-0199")).toEqual({ ok: false });
    expect(normalizePhone("202-155-0148")).toEqual({ ok: false });
    expect(normalizePhone("202-555-0148 ext 2")).toEqual({ ok: false });
  });
});

describe("signup tokens", () => {
  it("accepts uuid version 4 and rejects anything else", () => {
    expect(isUuid(crypto.randomUUID())).toBe(true);
    expect(isUuid("not-a-token")).toBe(false);
    expect(isUuid("11111111-1111-4111-8111-111111111111")).toBe(true);
  });
});
