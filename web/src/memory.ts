/**
 * On-device memory of the visitor's own signup, kept in localStorage only.
 * Nothing here is sent anywhere except the token, which the existing API already uses.
 */
export const MEMORY_KEY = "laundry101.me.v1";

export type Remembered = {
  token: string | null;
  name: string;
  phone: string | null;
};

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function storage(): StorageLike | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

function cleanText(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

export function readRemembered(store: StorageLike | null = storage()): Remembered | null {
  if (!store) return null;
  try {
    const raw = store.getItem(MEMORY_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Record<string, unknown>;
    if (!data || typeof data !== "object") return null;
    const name = cleanText(data.name);
    if (!name) return null;
    return { token: cleanText(data.token), name, phone: cleanText(data.phone) };
  } catch {
    return null;
  }
}

export function rememberBooking(
  booking: { token: string; name: string; phone: string | null },
  store: StorageLike | null = storage(),
): void {
  if (!store) return;
  try {
    const value: Remembered = {
      token: cleanText(booking.token),
      name: booking.name.trim(),
      phone: cleanText(booking.phone),
    };
    if (!value.name) return;
    store.setItem(MEMORY_KEY, JSON.stringify(value));
  } catch {
    // Storage can be unavailable (private mode, blocked). Remembering is best effort.
  }
}

/** The booking no longer exists: drop the token but keep the name and phone for prefill. */
export function forgetRememberedToken(store: StorageLike | null = storage()): void {
  const current = readRemembered(store);
  if (!store || !current) return;
  try {
    store.setItem(MEMORY_KEY, JSON.stringify({ ...current, token: null }));
  } catch {
    // ignore
  }
}

export function clearRemembered(store: StorageLike | null = storage()): void {
  if (!store) return;
  try {
    store.removeItem(MEMORY_KEY);
  } catch {
    // ignore
  }
}
