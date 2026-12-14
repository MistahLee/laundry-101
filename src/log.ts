export type LogFields = Record<string, string | number | boolean | null>;
export type Logger = (event: string, fields?: LogFields) => void;

export function createLogger(secret: string | undefined, write: (line: string) => void = console.log): Logger {
  return (event, fields) => {
    const safe: LogFields = {};
    for (const [key, value] of Object.entries(fields ?? {})) {
      if (/secret|authorization|phone|token/i.test(key)) continue;
      safe[key] = value;
    }
    let line = JSON.stringify({ event, ...safe });
    if (secret) line = line.split(secret).join("[redacted]");
    line = line.replace(/Bearer\s+\S+/gi, "Bearer [redacted]");
    write(line);
  };
}

export function safeError(error: unknown, secret: string | undefined): string {
  let message = error instanceof Error ? error.message : "request failed";
  message = message.replace(/\s+/g, " ").slice(0, 180);
  if (secret) message = message.split(secret).join("[redacted]");
  return message.replace(/Bearer\s+\S+/gi, "Bearer [redacted]");
}
