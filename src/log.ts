export type LogFields = Record<string, string | number | boolean | null>;
export type Logger = (event: string, fields?: LogFields) => void;

export function redactSecrets(text: string, secrets: ReadonlyArray<string | undefined>): string {
  let out = text;
  for (const secret of secrets) {
    if (!secret) continue;
    out = out.split(secret).join("[redacted]");
  }
  return out.replace(/Bearer\s+\S+/gi, "Bearer [redacted]");
}

export function createLogger(
  secret: string | undefined,
  write: (line: string) => void = console.log,
  alsoRedact: ReadonlyArray<string | undefined> = [],
): Logger {
  const secrets = [secret, ...alsoRedact];
  return (event, fields) => {
    const safe: LogFields = {};
    for (const [key, value] of Object.entries(fields ?? {})) {
      if (/secret|authorization|phone|token/i.test(key)) continue;
      safe[key] = value;
    }
    write(redactSecrets(JSON.stringify({ event, ...safe }), secrets));
  };
}

export function safeError(error: unknown, ...secrets: Array<string | undefined>): string {
  const message = error instanceof Error ? error.message : "request failed";
  return redactSecrets(message.replace(/\s+/g, " "), secrets).slice(0, 180);
}
