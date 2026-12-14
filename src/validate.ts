/** A place label. Allows letters, numbers, spaces, and ordinary punctuation. */
export function sanitizePlace(input: unknown, max = 80): string | null {
  if (typeof input !== "string") return null;
  const cleaned = input
    .normalize("NFKC")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length < 1 || cleaned.length > max) return null;
  if (!/^[\p{L}\p{M}0-9]+(?:[ .'’,-]*[\p{L}\p{M}0-9]+)*$/u.test(cleaned)) return null;
  return cleaned;
}

export function sanitizeName(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const cleaned = input
    .normalize("NFKC")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length < 1 || cleaned.length > 60) return null;
  if (!/^[\p{L}\p{M}]+(?:[ .'’-]*[\p{L}\p{M}]+)*$/u.test(cleaned)) return null;
  return cleaned;
}

export function normalizePhone(input: unknown): { ok: true; phone?: string } | { ok: false } {
  if (input == null || input === "") return { ok: true };
  if (typeof input !== "string") return { ok: false };
  const trimmed = input.trim();
  if (!trimmed) return { ok: true };
  if (trimmed.length > 20 || !/^[0-9+().\-\s]+$/.test(trimmed)) return { ok: false };
  const digits = trimmed.replace(/\D/g, "");
  const national = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (national.length !== 10) return { ok: false };
  if (national[0] === "0" || national[0] === "1") return { ok: false };
  if (national[3] === "0" || national[3] === "1") return { ok: false };
  return { ok: true, phone: `+1${national}` };
}

export function formatPhoneDisplay(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  const national = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (national.length !== 10) return phone;
  return `(${national.slice(0, 3)}) ${national.slice(3, 6)}-${national.slice(6)}`;
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
