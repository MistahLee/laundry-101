import { describe, expect, it, vi } from "vitest";
import { createLogger } from "../src/log.js";
import { createRuntime } from "../src/deps.js";
import { applySchema, sqliteExecutor } from "../src/store/sqlite.js";
import { createSqlStore } from "../src/store/sql-store.js";
import type { DeliveryResult } from "../src/webhook.js";
import { DatabaseSync } from "node:sqlite";
import { createTestContext, lessonSlot, postBooking } from "./helpers.js";

const afternoon = () => lessonSlot("Wed Dec 9, 3:15 PM ET");

describe("booking API", () => {
  it("books a time once, even when two people submit together", async () => {
    const ctx = createTestContext();
    const slot = afternoon();
    const responses = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        postBooking(ctx.app, { name: "Alex", slotIso: slot.slotIso }, `203.0.113.${index + 1}`),
      ),
    );
    const statuses = responses.map((response) => response.status).sort();
    expect(statuses.filter((status) => status === 201)).toHaveLength(1);
    expect(statuses.filter((status) => status === 409)).toHaveLength(7);
    expect(await ctx.store.listBookedSlotIsos()).toEqual([slot.slotIso]);
    const schedule = await (await ctx.app.request("/api/slots")).json();
    const taken = schedule.days[0].slots.find((item: { slotIso: string }) => item.slotIso === slot.slotIso);
    expect(taken.status).toBe("taken");
    ctx.close();
  });

  it("returns confirmation while the webhook is still running and records a failure", async () => {
    let release: (value: DeliveryResult) => void = () => {};
    const gate = new Promise<DeliveryResult>((resolve) => {
      release = resolve;
    });
    const ctx = createTestContext({ deliver: () => gate });
    const slot = afternoon();
    const response = await postBooking(ctx.app, { name: "  Jordan  ", slotIso: slot.slotIso, phone: "(202) 555-0148" });
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body).toMatchObject({
      name: "Jordan",
      slot: "Wed Dec 9, 3:15 PM ET",
      slotIso: slot.slotIso,
      phone: "+12025550148",
    });
    expect((await ctx.store.getBooking(body.token))?.webhookStatus).toBe("pending");
    release({ status: "failed", attempts: 3, error: "HTTP 500" });
    await ctx.flush();
    const saved = await ctx.store.getBooking(body.token);
    expect(saved?.webhookStatus).toBe("failed");
    expect(saved?.webhookError).toBe("HTTP 500");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("permissions-policy")).toContain("camera=()");
    ctx.close();
  });

  it("does not store or log a thrown secret, and still keeps the booking", async () => {
    const secret = "super-secret-value";
    const lines: string[] = [];
    const ctx = createTestContext({
      log: createLogger(secret, (line) => lines.push(line)),
      deliver: async () => {
        throw new Error(`Authorization: Bearer ${secret}`);
      },
    });
    const response = await postBooking(ctx.app, { name: "Riley", slotIso: afternoon().slotIso });
    const body = await response.json();
    await ctx.flush();
    expect(response.status).toBe(201);
    expect(JSON.stringify(body)).not.toContain(secret);
    expect((await ctx.store.getBooking(body.token))?.webhookError).toBe("unexpected failure");
    expect(lines.join("\n")).not.toContain(secret);
    ctx.close();
  });

  it("rejects bad input, past times, and the honeypot without booking", async () => {
    const now = new Date("2026-12-09T15:00:00.000Z");
    const ctx = createTestContext({ now });
    const past = lessonSlot("Wed Dec 9, 9:00 AM ET");
    const open = lessonSlot("Wed Dec 9, 10:15 AM ET");
    expect((await postBooking(ctx.app, { name: "<script>", slotIso: open.slotIso })).status).toBe(400);
    expect((await postBooking(ctx.app, { name: "Casey", slotIso: past.slotIso })).status).toBe(400);
    expect((await postBooking(ctx.app, { name: "Casey", slotIso: "2026-12-09T10:20:00-05:00" })).status).toBe(400);
    expect((await postBooking(ctx.app, { name: "Casey", slotIso: open.slotIso, phone: "12" })).status).toBe(400);
    const honeypot = await postBooking(ctx.app, { name: "Casey", slotIso: open.slotIso, website: "https://spam.example" });
    expect(honeypot.status).toBe(400);
    expect(await ctx.store.listBookedSlotIsos()).toEqual([]);
    expect(ctx.delivered).toEqual([]);

    const booked = await postBooking(ctx.app, { name: "Casey", slotIso: open.slotIso });
    expect(booked.status).toBe(201);
    const bookedBody = await booked.json();
    await ctx.flush();
    expect(ctx.delivered[0]).toEqual({
      name: "Casey",
      slot: "Wed Dec 9, 10:15 AM ET",
      slotIso: open.slotIso,
      manageUrl: `http://localhost/booked/${bookedBody.token}`,
    });
    expect(JSON.stringify(ctx.delivered[0])).not.toContain("phone");
    ctx.close();
  });

  it("releases the old time when the same signup changes time", async () => {
    const ctx = createTestContext();
    const firstSlot = lessonSlot("Wed Dec 9, 3:15 PM ET");
    const nextSlot = lessonSlot("Thu Dec 10, 10:00 AM ET");
    const heldSlot = lessonSlot("Thu Dec 10, 11:00 AM ET");
    const created = await postBooking(ctx.app, { name: "Alex", slotIso: firstSlot.slotIso });
    const createdBody = await created.json();
    const other = await postBooking(ctx.app, { name: "Jordan", slotIso: heldSlot.slotIso }, "203.0.113.20");
    expect(other.status).toBe(201);
    const moved = await postBooking(ctx.app, { name: "Alex", slotIso: nextSlot.slotIso, token: createdBody.token });
    expect(moved.status).toBe(200);
    expect(await moved.json()).toMatchObject({ token: createdBody.token, slot: "Thu Dec 10, 10:00 AM ET" });
    const replacement = await postBooking(ctx.app, { name: "Riley", slotIso: firstSlot.slotIso }, "203.0.113.21");
    expect(replacement.status).toBe(201);
    const conflict = await postBooking(
      ctx.app,
      { name: "Alex", slotIso: heldSlot.slotIso, token: createdBody.token },
      "203.0.113.22",
    );
    expect(conflict.status).toBe(409);
    expect((await ctx.store.getBooking(createdBody.token))?.slotIso).toBe(nextSlot.slotIso);

    const withToken = await (await ctx.app.request(`/api/slots?token=${createdBody.token}`)).json();
    const own = withToken.days[1].slots.find((item: { slotIso: string }) => item.slotIso === nextSlot.slotIso);
    expect(own.status).toBe("open");
    const hidden = await (await ctx.app.request("/api/slots")).json();
    const hiddenOwn = hidden.days[1].slots.find((item: { slotIso: string }) => item.slotIso === nextSlot.slotIso);
    expect(hiddenOwn.status).toBe("taken");

    const missing = await ctx.app.request("/api/bookings/11111111-1111-4111-8111-111111111111");
    expect(missing.status).toBe(404);
    const ics = await ctx.app.request(`/api/bookings/${createdBody.token}/laundry-101.ics`);
    expect(ics.headers.get("content-type")).toContain("text/calendar");
    expect(await ics.text()).toContain("DTSTART:20261210T150000Z");
    ctx.close();
  });

  it("rate limits an address and still lets another address book", async () => {
    const ctx = createTestContext({ maxAttempts: 2 });
    const slots = ["Wed Dec 9, 9:00 AM ET", "Wed Dec 9, 9:15 AM ET", "Wed Dec 9, 9:30 AM ET"].map((label) => lessonSlot(label));
    expect((await postBooking(ctx.app, { name: "Alex", slotIso: slots[0]?.slotIso }, "198.51.100.10")).status).toBe(201);
    expect((await postBooking(ctx.app, { name: "Alex", slotIso: slots[1]?.slotIso }, "198.51.100.10")).status).toBe(201);
    const limited = await postBooking(ctx.app, { name: "Alex", slotIso: slots[2]?.slotIso }, "198.51.100.10");
    expect(limited.status).toBe(429);
    expect((await postBooking(ctx.app, { name: "Jordan", slotIso: slots[2]?.slotIso }, "198.51.100.11")).status).toBe(201);
    ctx.close();
  });

  it("adds a manage link on the public domain to new bookings and rebookings", async () => {
    const publicBase = "https://laundry.example.com";
    const ctx = createTestContext({ publicBaseUrl: publicBase });
    const created = await postBooking(ctx.app, { name: "Alex", slotIso: afternoon().slotIso });
    const createdBody = await created.json();
    const moved = await postBooking(ctx.app, {
      name: "Alex",
      slotIso: lessonSlot("Thu Dec 10, 10:00 AM ET").slotIso,
      token: createdBody.token,
    });
    expect(created.status).toBe(201);
    expect(moved.status).toBe(200);
    await ctx.flush();
    expect(ctx.delivered).toHaveLength(2);
    for (const payload of ctx.delivered) {
      expect(payload.manageUrl).toBe(`${publicBase}/booked/${createdBody.token}`);
    }
    ctx.close();
  });

  it("uses the request origin for the manage link when PUBLIC_BASE_URL is not set", async () => {
    const ctx = createTestContext();
    const response = await ctx.app.request("https://preview.example.test/api/bookings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Jordan", slotIso: afternoon().slotIso }),
    });
    const body = await response.json();
    await ctx.flush();
    expect(response.status).toBe(201);
    expect(ctx.delivered[0]?.manageUrl).toBe(`https://preview.example.test/booked/${body.token}`);
    ctx.close();
  });

  it("wires the runtime webhook with the server-side secret", async () => {
    const db = new DatabaseSync(":memory:");
    applySchema(db);
    const store = createSqlStore(sqliteExecutor(db));
    const secret = "runtime-secret-value";
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => new Response("ok", { status: 200 }));
    const pending: Promise<unknown>[] = [];
    const lines: string[] = [];
    const { app } = createRuntime({
      store,
      webhookUrl: "https://example.test/hook",
      webhookSecret: secret,
      now: () => new Date("2026-12-08T16:00:00.000Z"),
      waitUntil: (promise) => {
        pending.push(promise);
      },
      fetchImpl,
      log: createLogger(secret, (line) => lines.push(line)),
    });
    const slot = afternoon();
    const response = await postBooking(app, { name: "Jordan", slotIso: slot.slotIso });
    expect(response.status).toBe(201);
    await Promise.all(pending);
    expect(fetchImpl).toHaveBeenCalledOnce();
    const headers = new Headers(fetchImpl.mock.calls[0]?.[1]?.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${secret}`);
    expect(JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body))).toMatchObject({
      name: "Jordan",
      slot: "Wed Dec 9, 3:15 PM ET",
      slotIso: slot.slotIso,
    });
    expect(lines.join("\n")).not.toContain(secret);
    expect((await store.getBooking((await response.clone().json()).token))?.webhookStatus).toBe("sent");
    db.close();
  });
});
