-- One row per lesson time. UNIQUE(slot_iso) is the lock that prevents double booking.
CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slot_iso TEXT NOT NULL UNIQUE,
  phone TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  webhook_status TEXT NOT NULL CHECK (webhook_status IN ('pending', 'sent', 'failed')),
  webhook_attempts INTEGER NOT NULL DEFAULT 0,
  webhook_error TEXT
);

CREATE TABLE IF NOT EXISTS rate_limits (
  ip TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (ip, window_start)
);
