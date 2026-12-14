import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createTestContext } from "./helpers.js";

describe("booking store", () => {
  it("keeps the slot unique in the schema and under concurrent inserts", async () => {
    const schema = readFileSync("migrations/0001_init.sql", "utf8");
    expect(schema).toMatch(/slot_iso TEXT NOT NULL UNIQUE/);
    const ctx = createTestContext();
    const slot = "2026-12-09T15:15:00-05:00";
    const [first, second] = await Promise.all([
      ctx.store.createBooking({ name: "Alex", slotIso: slot, phone: null, nowIso: "2026-12-08T16:00:00.000Z" }),
      ctx.store.createBooking({ name: "Jordan", slotIso: slot, phone: null, nowIso: "2026-12-08T16:00:00.000Z" }),
    ]);
    const saved = [first, second].filter((result) => result.ok);
    expect(saved).toHaveLength(1);
    expect(await ctx.store.listBookedSlotIsos()).toEqual([slot]);
    ctx.close();
  });

  it("frees the previous slot on rebook and refuses a slot someone else holds", async () => {
    const ctx = createTestContext();
    const nowIso = "2026-12-08T16:00:00.000Z";
    const first = await ctx.store.createBooking({ name: "Alex", slotIso: "slot-a", phone: null, nowIso });
    const other = await ctx.store.createBooking({ name: "Jordan", slotIso: "slot-b", phone: null, nowIso });
    if (!first.ok || !other.ok) throw new Error("setup failed");
    const moved = await ctx.store.rebook({ token: first.token, name: "Alex", slotIso: "slot-c", phone: null, nowIso });
    expect(moved).toEqual({ ok: true, token: first.token });
    const taken = await ctx.store.createBooking({ name: "Riley", slotIso: "slot-a", phone: null, nowIso });
    expect(taken.ok).toBe(true);
    const blocked = await ctx.store.rebook({ token: first.token, name: "Alex", slotIso: "slot-b", phone: "+12025550148", nowIso });
    expect(blocked).toEqual({ ok: false, reason: "taken" });
    expect((await ctx.store.getBooking(first.token))?.slotIso).toBe("slot-c");
    expect(await ctx.store.rebook({ token: crypto.randomUUID(), name: "Alex", slotIso: "slot-d", phone: null, nowIso })).toEqual({
      ok: false,
      reason: "not_found",
    });
    ctx.close();
  });

  it("limits repeated attempts from one address", async () => {
    const ctx = createTestContext();
    const now = Date.parse("2026-12-08T16:00:00.000Z");
    const windowMs = 10 * 60 * 1000;
    expect(await ctx.store.consumeRateLimit("203.0.113.8", now, windowMs, 2)).toBe(true);
    expect(await ctx.store.consumeRateLimit("203.0.113.8", now + 1000, windowMs, 2)).toBe(true);
    expect(await ctx.store.consumeRateLimit("203.0.113.8", now + 2000, windowMs, 2)).toBe(false);
    expect(await ctx.store.consumeRateLimit("203.0.113.9", now, windowMs, 2)).toBe(true);
    expect(await ctx.store.consumeRateLimit("203.0.113.8", now + windowMs, windowMs, 2)).toBe(true);
    ctx.close();
  });
});
