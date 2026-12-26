import type { WebhookPayload } from "./contract.js";
import { safeError, type Logger } from "./log.js";

/** http(s) URL with no embedded userinfo. The webhook URL is a capability, so a weird scheme must not be called. */
export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.username || url.password) return false;
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export const TEST_PING = { test: true, name: "TEST", slot: "test ping" } as const;

export type DeliveryResult = {
  status: "sent" | "failed";
  attempts: number;
  error?: string;
};

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

function retryable(status: number | undefined): boolean {
  if (status == null) return true;
  if (status === 429 || status >= 500) return true;
  return false;
}

export async function postJsonWebhook(options: {
  url: string;
  secret: string;
  body: unknown;
  fetchImpl?: FetchLike;
  log?: Logger;
}): Promise<{ ok: boolean; status?: number; error?: string }> {
  if (!isHttpUrl(options.url)) return { ok: false, error: "invalid url" };
  const fetchImpl = options.fetchImpl ?? ((url, init) => fetch(url, init));
  try {
    const response = await fetchImpl(options.url, {
      method: "POST",
      redirect: "manual",
      headers: {
        Authorization: `Bearer ${options.secret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(options.body),
      signal: AbortSignal.timeout(4000),
    });
    if (response.status >= 300 && response.status < 400) {
      options.log?.("webhook_failed", { status: response.status, reason: "redirect" });
      return { ok: false, status: response.status, error: "redirect" };
    }
    if (!response.ok) {
      options.log?.("webhook_failed", { status: response.status });
      return { ok: false, status: response.status, error: `HTTP ${response.status}` };
    }
    options.log?.("webhook_sent", { status: response.status });
    return { ok: true, status: response.status };
  } catch (error) {
    const message = safeError(error, options.secret, options.url);
    options.log?.("webhook_failed", { status: "network", reason: message });
    return { ok: false, error: message };
  }
}

/** The private manage page for a booking, on PUBLIC_BASE_URL when set, otherwise on the request origin. */
export function buildManageUrl(configuredBase: string | undefined, requestUrl: string, token: string): string {
  let base = new URL(requestUrl).origin;
  if (configuredBase && isHttpUrl(configuredBase)) base = new URL(configuredBase).origin;
  return `${base}/booked/${encodeURIComponent(token)}`;
}

export function bookingWebhookBody(input: {
  name: string;
  slot: string;
  slotIso: string;
  phone?: string;
  manageUrl: string;
}): WebhookPayload {
  const body: WebhookPayload = { name: input.name, slot: input.slot, slotIso: input.slotIso, manageUrl: input.manageUrl };
  if (input.phone) body.phone = input.phone;
  return body;
}

export async function deliverWebhook(options: {
  url: string | undefined;
  secret: string | undefined;
  payload: WebhookPayload;
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  log?: Logger;
  maxAttempts?: number;
}): Promise<DeliveryResult> {
  if (!options.url || !options.secret || !isHttpUrl(options.url)) {
    options.log?.("webhook_not_configured", {});
    const error = options.url && options.secret && !isHttpUrl(options.url) ? "invalid url" : "not configured";
    return { status: "failed", attempts: 0, error };
  }
  const maxAttempts = options.maxAttempts ?? 3;
  const sleep = options.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  let lastError = "request failed";
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const result = await postJsonWebhook({
      url: options.url,
      secret: options.secret,
      body: options.payload,
      fetchImpl: options.fetchImpl,
      log: options.log,
    });
    if (result.ok) return { status: "sent", attempts: attempt };
    lastError = result.error ?? "request failed";
    if (!retryable(result.status) || attempt === maxAttempts) {
      return { status: "failed", attempts: attempt, error: lastError };
    }
    await sleep(250);
  }
  return { status: "failed", attempts: maxAttempts, error: lastError };
}

export async function runWebhookTest(options: {
  env: Record<string, string | undefined>;
  fetchImpl?: FetchLike;
  log?: Logger;
}): Promise<{ ok: boolean; status?: number; error?: string }> {
  const url = options.env.WEBHOOK_URL;
  const secret = options.env.WEBHOOK_SECRET;
  if (!url || !secret) return { ok: false, error: "missing env" };
  return postJsonWebhook({ url, secret, body: TEST_PING, fetchImpl: options.fetchImpl, log: options.log });
}
