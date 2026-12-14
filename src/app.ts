import { Hono } from "hono";
import type { Context } from "hono";
import type { AppConfig } from "./config.js";
import { ConfigError } from "./config.js";
import type { BookingJson, WebhookPayload } from "./contract.js";
import { baselineSecurityHeaders } from "./http-headers.js";
import { buildIcs } from "./ics.js";
import type { Logger } from "./log.js";
import { messages } from "./messages.js";
import { buildSchedule, findGeneratedSlot } from "./slots.js";
import { labelFromSlotIso } from "./time.js";
import type { BookingStore } from "./store/types.js";
import { isUuid, normalizePhone, sanitizeName } from "./validate.js";
import type { DeliveryResult } from "./webhook.js";
import { bookingWebhookBody, buildManageUrl } from "./webhook.js";

export type Deps = {
  store: BookingStore;
  config: AppConfig;
  now: () => Date;
  deliver: (payload: WebhookPayload) => Promise<DeliveryResult>;
  log: Logger;
  rateLimit: { maxAttempts: number; windowMs: number };
  waitUntil?: (promise: Promise<unknown>) => void;
  publicBaseUrl?: string;
};

function clientIp(c: Context): string {
  const raw = c.req.header("cf-connecting-ip") ?? c.req.header("x-real-ip") ?? "unknown";
  return (raw.split(",")[0] ?? "unknown").trim().slice(0, 64) || "unknown";
}

export const MAX_JSON_BODY_BYTES = 8_000;

function slotLabel(config: AppConfig, slotIso: string): string {
  return findGeneratedSlot(config, slotIso, 0)?.fullLabel ?? labelFromSlotIso(slotIso) ?? slotIso;
}

export function createApp(deps: Deps) {
  const app = new Hono();

  app.use("*", async (c, next) => {
    await next();
    for (const [name, value] of Object.entries(baselineSecurityHeaders)) c.header(name, value);
    if (!c.res.headers.has("Cache-Control")) c.header("Cache-Control", "no-store");
  });

  app.get("/api/slots", async (c) => {
    const token = c.req.query("token");
    const taken = new Set(await deps.store.listBookedSlotIsos());
    if (token && isUuid(token)) {
      const mine = await deps.store.getBooking(token);
      if (mine) taken.delete(mine.slotIso);
    }
    return c.json(buildSchedule(deps.config, deps.now().getTime(), taken));
  });

  app.get("/api/bookings/:token/laundry-101.ics", async (c) => {
    const token = c.req.param("token");
    if (!isUuid(token)) return c.json({ error: messages.notFound }, 404);
    const booking = await deps.store.getBooking(token);
    if (!booking) return c.json({ error: messages.notFound }, 404);
    const ics = await buildIcs({
      token: booking.id,
      name: booking.name,
      slotIso: booking.slotIso,
      durationMinutes: deps.config.intervalMinutes,
      now: deps.now(),
      hostName: deps.config.hostName,
      placeName: deps.config.placeName,
      placeDetail: deps.config.placeDetail,
    });
    return c.body(ics, 200, {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="laundry-101.ics"',
    });
  });

  app.get("/api/bookings/:token", async (c) => {
    const token = c.req.param("token");
    if (!isUuid(token)) return c.json({ error: messages.notFound }, 404);
    const booking = await deps.store.getBooking(token);
    if (!booking) return c.json({ error: messages.notFound }, 404);
    const body: BookingJson = {
      token: booking.id,
      name: booking.name,
      slot: slotLabel(deps.config, booking.slotIso),
      slotIso: booking.slotIso,
      phone: booking.phone,
    };
    return c.json(body);
  });

  app.post("/api/bookings", async (c) => {
    const allowed = await deps.store.consumeRateLimit(
      clientIp(c),
      deps.now().getTime(),
      deps.rateLimit.windowMs,
      deps.rateLimit.maxAttempts,
    );
    if (!allowed) {
      deps.log("rate_limited", {});
      return c.json({ error: messages.rate }, 429);
    }

    const declared = Number(c.req.header("content-length") ?? "0");
    if (Number.isFinite(declared) && declared > MAX_JSON_BODY_BYTES) return c.json({ error: messages.tooLarge }, 413);

    let text: string;
    try {
      text = await c.req.text();
    } catch {
      return c.json({ error: messages.unread }, 400);
    }
    if (text.length > MAX_JSON_BODY_BYTES) return c.json({ error: messages.tooLarge }, 413);

    let payload: unknown;
    try {
      payload = JSON.parse(text);
    } catch {
      return c.json({ error: messages.unread }, 400);
    }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return c.json({ error: messages.unread }, 400);
    const body = payload as Record<string, unknown>;

    const website = body.website;
    const honeypotTripped = typeof website === "string" ? website.trim() !== "" : website != null;
    if (honeypotTripped) {
      deps.log("honeypot", {});
      return c.json({ error: messages.honeypot }, 400);
    }

    let token: string | undefined;
    if (body.token != null && body.token !== "") {
      if (typeof body.token !== "string" || !isUuid(body.token)) return c.json({ error: messages.badToken }, 400);
      token = body.token;
    }

    const name = sanitizeName(body.name);
    if (!name) return c.json({ error: messages.name }, 400);
    const phoneResult = normalizePhone(body.phone);
    if (!phoneResult.ok) return c.json({ error: messages.phone }, 400);
    if (typeof body.slotIso !== "string") return c.json({ error: messages.slot }, 400);

    const slot = findGeneratedSlot(deps.config, body.slotIso, deps.now().getTime());
    if (!slot) return c.json({ error: messages.slot }, 400);

    const nowIso = deps.now().toISOString();
    const phone = phoneResult.phone ?? null;
    const saved = token
      ? await deps.store.rebook({ token, name, slotIso: slot.slotIso, phone, nowIso })
      : await deps.store.createBooking({ name, slotIso: slot.slotIso, phone, nowIso });

    if (!saved.ok) {
      deps.log(saved.reason === "taken" ? "booking_conflict" : "booking_missing", {});
      if (saved.reason === "not_found") return c.json({ error: messages.badToken }, 404);
      return c.json({ error: messages.taken }, 409);
    }

    const webhookPayload = bookingWebhookBody({
      name,
      slot: slot.fullLabel,
      slotIso: slot.slotIso,
      phone: phoneResult.phone,
      manageUrl: buildManageUrl(deps.publicBaseUrl, c.req.url, saved.token),
    });
    const job = recordWebhook(deps, saved.token, webhookPayload);
    if (deps.waitUntil) deps.waitUntil(job);
    else await job;

    deps.log("booking_saved", { slot: slot.slotIso });
    const response: BookingJson = {
      token: saved.token,
      name,
      slot: slot.fullLabel,
      slotIso: slot.slotIso,
      phone,
    };
    return c.json(response, token ? 200 : 201);
  });

  app.notFound((c) => c.json({ error: messages.notFound }, 404));
  app.onError((error, c) => {
    if (error instanceof ConfigError) deps.log("config_error", { message: error.message });
    else deps.log("request_error", {});
    return c.json({ error: messages.generic }, 500);
  });

  return app;
}

function recordWebhook(deps: Deps, token: string, payload: WebhookPayload): Promise<void> {
  return (async () => {
    let result: DeliveryResult;
    try {
      result = await deps.deliver(payload);
    } catch {
      deps.log("webhook_failed", { outcome: "threw" });
      result = { status: "failed", attempts: 1, error: "unexpected failure" };
    }
    try {
      await deps.store.markWebhook(token, result.status, result.attempts, result.error ?? null);
    } catch {
      deps.log("webhook_status_write_failed", {});
    }
  })();
}
