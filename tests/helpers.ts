import { DatabaseSync } from "node:sqlite";
import { createApp, type Deps } from "../src/app.js";
import { parseConfig } from "../src/config.js";
import type { WebhookPayload } from "../src/contract.js";
import { generateSlots } from "../src/slots.js";
import { applySchema, sqliteExecutor } from "../src/store/sqlite.js";
import { createSqlStore } from "../src/store/sql-store.js";
import type { DeliveryResult } from "../src/webhook.js";

export function lessonSlot(fullLabel: string) {
  const slot = generateSlots(parseConfig({})).find((item) => item.fullLabel === fullLabel);
  if (!slot) throw new Error(`No lesson slot labeled ${fullLabel}`);
  return slot;
}

export function createTestContext(options?: {
  now?: Date;
  deliver?: Deps["deliver"];
  log?: Deps["log"];
  maxAttempts?: number;
  env?: Record<string, string>;
  publicBaseUrl?: string;
}) {
  const db = new DatabaseSync(":memory:");
  applySchema(db);
  const store = createSqlStore(sqliteExecutor(db));
  const delivered: WebhookPayload[] = [];
  const pending: Promise<unknown>[] = [];
  const deliver =
    options?.deliver ??
    (async (payload: WebhookPayload): Promise<DeliveryResult> => {
      delivered.push(payload);
      return { status: "sent", attempts: 1 };
    });
  const app = createApp({
    store,
    config: parseConfig(options?.env ?? {}),
    now: () => options?.now ?? new Date("2026-12-08T16:00:00.000Z"),
    deliver,
    log: options?.log ?? (() => {}),
    rateLimit: { maxAttempts: options?.maxAttempts ?? 40, windowMs: 10 * 60 * 1000 },
    publicBaseUrl: options?.publicBaseUrl,
    waitUntil: (promise) => {
      pending.push(promise);
    },
  });
  return {
    app,
    store,
    delivered,
    flush: () => Promise.all(pending),
    close: () => db.close(),
  };
}

export function postBooking(
  app: { request: (input: string, init?: RequestInit) => Response | Promise<Response> },
  body: unknown,
  ip = "203.0.113.10",
) {
  return app.request("/api/bookings", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": ip },
    body: JSON.stringify(body),
  });
}
