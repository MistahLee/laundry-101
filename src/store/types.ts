export type BookingRecord = {
  id: string;
  name: string;
  slotIso: string;
  phone: string | null;
  webhookStatus: string;
  webhookAttempts: number;
  webhookError: string | null;
};

export type SaveResult = { ok: true; token: string } | { ok: false; reason: "taken" | "not_found" };

export interface BookingStore {
  listBookedSlotIsos(): Promise<string[]>;
  getBooking(id: string): Promise<BookingRecord | null>;
  createBooking(input: { name: string; slotIso: string; phone: string | null; nowIso: string }): Promise<SaveResult>;
  rebook(input: { token: string; name: string; slotIso: string; phone: string | null; nowIso: string }): Promise<SaveResult>;
  markWebhook(id: string, status: "sent" | "failed", attempts: number, error: string | null): Promise<void>;
  /** Returns true when this attempt is still under the limit. */
  consumeRateLimit(ip: string, nowMs: number, windowMs: number, maxAttempts: number): Promise<boolean>;
}

export interface SqlExecutor {
  get<T>(sql: string, params: unknown[]): Promise<T | null>;
  all<T>(sql: string, params: unknown[]): Promise<T[]>;
  run(sql: string, params: unknown[]): Promise<{ changes: number }>;
}
