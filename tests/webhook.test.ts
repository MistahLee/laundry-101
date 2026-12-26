import { afterEach, describe, expect, it, vi } from "vitest";
import { createLogger } from "../src/log.js";
import { TEST_PING, bookingWebhookBody, buildManageUrl, deliverWebhook, postJsonWebhook, runWebhookTest } from "../src/webhook.js";

const secret = "super-secret-value";

function jsonResponse(status: number) {
  return new Response("ok", { status });
}

describe("webhook client", () => {
  afterEach(() => vi.restoreAllMocks());

  it("posts the booking body with a bearer token and omits a blank phone", async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => new Response(null, { status: 204 }));
    const lines: string[] = [];
    const payload = bookingWebhookBody({
      name: "Jordan",
      slot: "Wed Dec 9, 3:15 PM ET",
      slotIso: "2026-12-09T15:15:00-05:00",
      manageUrl: "https://laundry.example.com/booked/11111111-1111-4111-8111-111111111111",
    });
    expect(Object.keys(payload)).toEqual(["name", "slot", "slotIso", "manageUrl"]);
    const result = await postJsonWebhook({
      url: "https://example.test/hook",
      secret,
      body: payload,
      fetchImpl,
      log: createLogger(secret, (line) => lines.push(line)),
    });
    expect(result).toEqual({ ok: true, status: 204 });
    expect(fetchImpl).toHaveBeenCalledOnce();
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe("https://example.test/hook");
    const headers = new Headers(init?.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${secret}`);
    expect(headers.get("content-type")).toBe("application/json");
    expect(init?.redirect).toBe("manual");
    expect(JSON.parse(String(init?.body))).toEqual({
      name: "Jordan",
      slot: "Wed Dec 9, 3:15 PM ET",
      slotIso: "2026-12-09T15:15:00-05:00",
      manageUrl: "https://laundry.example.com/booked/11111111-1111-4111-8111-111111111111",
    });
    expect(lines.join("\n")).not.toContain(secret);
  });

  it("includes a phone only when one was provided", () => {
    expect(bookingWebhookBody({ name: "Alex", slot: "slot", slotIso: "iso", phone: "+12025550148", manageUrl: "https://laundry.example.com/booked/11111111-1111-4111-8111-111111111111" }).phone).toBe("+12025550148");
  });

  it("retries server errors and does not retry a rejected request", async () => {
    const flaky = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse(500));
    flaky.mockResolvedValueOnce(jsonResponse(500)).mockResolvedValueOnce(jsonResponse(500)).mockResolvedValueOnce(jsonResponse(200));
    const sleeps: number[] = [];
    const recovered = await deliverWebhook({
      url: "https://example.test/hook",
      secret,
      payload: { name: "Alex", slot: "Wed Dec 9, 9:00 AM ET", slotIso: "2026-12-09T09:00:00-05:00", manageUrl: "https://laundry.example.com/booked/11111111-1111-4111-8111-111111111111" },
      fetchImpl: flaky,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      log: () => {},
    });
    expect(recovered).toEqual({ status: "sent", attempts: 3 });
    expect(flaky).toHaveBeenCalledTimes(3);
    expect(sleeps).toEqual([250, 250]);

    const rejected = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse(400));
    const failed = await deliverWebhook({
      url: "https://example.test/hook",
      secret,
      payload: { name: "Alex", slot: "slot", slotIso: "iso", manageUrl: "https://laundry.example.com/booked/11111111-1111-4111-8111-111111111111" },
      fetchImpl: rejected,
      sleep: async () => {},
      log: () => {},
    });
    expect(failed).toEqual({ status: "failed", attempts: 1, error: "HTTP 400" });
    expect(rejected).toHaveBeenCalledOnce();
  });

  it("does not call a non-http webhook url", async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse(200));
    const result = await deliverWebhook({
      url: "file:///tmp/hook",
      secret,
      payload: {
        name: "Alex",
        slot: "slot",
        slotIso: "iso",
        manageUrl: "https://laundry.example.com/booked/11111111-1111-4111-8111-111111111111",
      },
      fetchImpl,
      log: () => {},
    });
    expect(result).toEqual({ status: "failed", attempts: 0, error: "invalid url" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("does not follow redirects or call out when the secret is missing", async () => {
    const redirected = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse(302));
    const redirectResult = await deliverWebhook({
      url: "https://example.test/hook",
      secret,
      payload: { name: "Alex", slot: "slot", slotIso: "iso", manageUrl: "https://laundry.example.com/booked/11111111-1111-4111-8111-111111111111" },
      fetchImpl: redirected,
      log: () => {},
    });
    expect(redirectResult).toMatchObject({ status: "failed", attempts: 1, error: "redirect" });
    expect(redirected).toHaveBeenCalledOnce();

    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse(500));
    const missing = await deliverWebhook({
      url: "https://example.test/hook",
      secret: undefined,
      payload: { name: "Alex", slot: "slot", slotIso: "iso", manageUrl: "https://laundry.example.com/booked/11111111-1111-4111-8111-111111111111" },
      fetchImpl,
      log: () => {},
    });
    expect(missing).toEqual({ status: "failed", attempts: 0, error: "not configured" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("never logs the secret when the request fails with the token in the error", async () => {
    const lines: string[] = [];
    const result = await deliverWebhook({
      url: "https://example.test/hook",
      secret,
      payload: { name: "Alex", slot: "slot", slotIso: "iso", manageUrl: "https://laundry.example.com/booked/11111111-1111-4111-8111-111111111111" },
      fetchImpl: async (_url: string, _init?: RequestInit) => {
        throw new Error(`connect failed Authorization: Bearer ${secret}`);
      },
      sleep: async () => {},
      log: createLogger(secret, (line) => lines.push(line)),
    });
    expect(result.status).toBe("failed");
    expect(result.error).not.toContain(secret);
    expect(result.error).toContain("[redacted]");
    expect(lines.join("\n")).not.toContain(secret);
  });

  it("sends one test ping and nothing else", async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse(200));
    const lines: string[] = [];
    const result = await runWebhookTest({
      env: { WEBHOOK_URL: "https://example.test/hook", WEBHOOK_SECRET: secret },
      fetchImpl,
      log: createLogger(secret, (line) => lines.push(line)),
    });
    expect(result.ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body))).toEqual(TEST_PING);
    expect(lines.join("\n")).not.toContain(secret);

    const skipped = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse(200));
    const missing = await runWebhookTest({ env: { WEBHOOK_URL: "https://example.test/hook" }, fetchImpl: skipped });
    expect(missing).toEqual({ ok: false, error: "missing env" });
    expect(skipped).not.toHaveBeenCalled();
  });
});

describe("manage link", () => {
  const token = "11111111-1111-4111-8111-111111111111";
  const publicBase = "https://laundry.example.com";

  it("uses PUBLIC_BASE_URL over the request origin", () => {
    expect(buildManageUrl(`${publicBase}/`, "http://127.0.0.1:8788/api/bookings", token)).toBe(`${publicBase}/booked/${token}`);
  });

  it("falls back to the request origin when PUBLIC_BASE_URL is missing or invalid", () => {
    expect(buildManageUrl(undefined, "https://preview.example.test/api/bookings", token)).toBe(
      `https://preview.example.test/booked/${token}`,
    );
    expect(buildManageUrl("", "https://preview.example.test/api/bookings", token)).toBe(
      `https://preview.example.test/booked/${token}`,
    );
    expect(buildManageUrl("not a url", "https://preview.example.test/api/bookings", token)).toBe(
      `https://preview.example.test/booked/${token}`,
    );
    expect(buildManageUrl("javascript:alert(1)", "https://preview.example.test/api/bookings", token)).toBe(
      `https://preview.example.test/booked/${token}`,
    );
    expect(buildManageUrl("https://user:pass@laundry.example.com", "https://preview.example.test/api/bookings", token)).toBe(
      `https://preview.example.test/booked/${token}`,
    );
  });
});
