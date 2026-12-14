import { describe, expect, it } from "vitest";
import { parseRoute } from "../web/src/route.js";

describe("routes", () => {
  it("maps the three screens", () => {
    expect(parseRoute("/")).toEqual({ name: "pitch" });
    expect(parseRoute("/schedule")).toEqual({ name: "schedule" });
    expect(parseRoute("/schedule?token=abc")).toEqual({ name: "schedule", token: "abc" });
    expect(parseRoute("/booked/11111111-1111-4111-8111-111111111111")).toEqual({
      name: "confirmed",
      token: "11111111-1111-4111-8111-111111111111",
    });
    expect(parseRoute("/missing")).toEqual({ name: "missing" });
  });
});
