import type { Hono } from "hono";
import { createApp, type Deps } from "./app.js";
import { parseConfig, type EnvMap } from "./config.js";
import { createLogger, type Logger } from "./log.js";
import type { BookingStore } from "./store/types.js";
import { deliverWebhook } from "./webhook.js";

export function createRuntime(options: {
  store: BookingStore;
  env?: EnvMap;
  webhookUrl?: string;
  webhookSecret?: string;
  now?: () => Date;
  waitUntil?: (promise: Promise<unknown>) => void;
  log?: Logger;
  fetchImpl?: (input: string, init: RequestInit) => Promise<Response>;
}): { app: Hono; deps: Deps } {
  const config = parseConfig(options.env ?? {});
  const log = options.log ?? createLogger(options.webhookSecret, console.log, [options.webhookUrl]);
  const deps: Deps = {
    store: options.store,
    config,
    now: options.now ?? (() => new Date()),
    log,
    rateLimit: { maxAttempts: 20, windowMs: 10 * 60 * 1000 },
    waitUntil: options.waitUntil,
    publicBaseUrl: typeof options.env?.PUBLIC_BASE_URL === "string" ? options.env.PUBLIC_BASE_URL : undefined,
    deliver: (payload) =>
      deliverWebhook({
        url: options.webhookUrl,
        secret: options.webhookSecret,
        payload,
        log,
        fetchImpl: options.fetchImpl,
      }),
  };
  return { app: createApp(deps), deps };
}
