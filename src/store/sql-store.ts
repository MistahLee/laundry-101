import type { BookingRecord, BookingStore, SaveResult, SqlExecutor } from "./types.js";

type BookingRow = {
  id: string;
  name: string;
  slot_iso: string;
  phone: string | null;
  webhook_status: string;
  webhook_attempts: number;
  webhook_error: string | null;
};

function isUniqueViolation(error: unknown): boolean {
  if (typeof error === "object" && error && "errcode" in error && (error as { errcode?: number }).errcode === 2067) return true;
  const message = error instanceof Error ? error.message : String(error);
  return /UNIQUE constraint failed/i.test(message);
}

function mapRow(row: BookingRow): BookingRecord {
  return {
    id: row.id,
    name: row.name,
    slotIso: row.slot_iso,
    phone: row.phone,
    webhookStatus: row.webhook_status,
    webhookAttempts: Number(row.webhook_attempts),
    webhookError: row.webhook_error,
  };
}

export function createSqlStore(db: SqlExecutor): BookingStore {
  return {
    async listBookedSlotIsos() {
      const rows = await db.all<{ slot_iso: string }>("SELECT slot_iso FROM bookings", []);
      return rows.map((row) => row.slot_iso);
    },

    async getBooking(id) {
      const row = await db.get<BookingRow>(
        `SELECT id, name, slot_iso, phone, webhook_status, webhook_attempts, webhook_error
         FROM bookings WHERE id = ?`,
        [id],
      );
      return row ? mapRow(row) : null;
    },

    async createBooking(input) {
      const token = crypto.randomUUID();
      try {
        await db.run(
          `INSERT INTO bookings
            (id, name, slot_iso, phone, created_at, updated_at, webhook_status, webhook_attempts)
           VALUES (?, ?, ?, ?, ?, ?, 'pending', 0)`,
          [token, input.name, input.slotIso, input.phone, input.nowIso, input.nowIso],
        );
        return { ok: true, token };
      } catch (error) {
        if (isUniqueViolation(error)) return { ok: false, reason: "taken" };
        throw error;
      }
    },

    async rebook(input): Promise<SaveResult> {
      try {
        const row = await db.get<{ id: string }>(
          `UPDATE bookings
           SET name = ?, phone = ?, slot_iso = ?, updated_at = ?,
               webhook_status = 'pending', webhook_attempts = 0, webhook_error = NULL
           WHERE id = ?
           RETURNING id`,
          [input.name, input.phone, input.slotIso, input.nowIso, input.token],
        );
        if (!row) return { ok: false, reason: "not_found" };
        return { ok: true, token: input.token };
      } catch (error) {
        if (isUniqueViolation(error)) return { ok: false, reason: "taken" };
        throw error;
      }
    },

    async markWebhook(id, status, attempts, error) {
      await db.run(
        `UPDATE bookings SET webhook_status = ?, webhook_attempts = ?, webhook_error = ? WHERE id = ?`,
        [status, attempts, error, id],
      );
    },

    async consumeRateLimit(ip, nowMs, windowMs, maxAttempts) {
      const safeIp = ip.slice(0, 64) || "unknown";
      const windowStart = Math.floor(nowMs / windowMs) * windowMs;
      await db.run("DELETE FROM rate_limits WHERE window_start < ?", [nowMs - 24 * 60 * 60 * 1000]);
      await db.run(
        `INSERT INTO rate_limits (ip, window_start, count)
         VALUES (?, ?, 1)
         ON CONFLICT(ip, window_start) DO UPDATE SET count = count + 1`,
        [safeIp, windowStart],
      );
      const row = await db.get<{ count: number }>("SELECT count FROM rate_limits WHERE ip = ? AND window_start = ?", [
        safeIp,
        windowStart,
      ]);
      return Number(row?.count ?? 1) <= maxAttempts;
    },
  };
}
