import { createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { MAX_JSON_BODY_BYTES } from "./app.js";
import { ConfigError } from "./config.js";
import { createRuntime } from "./deps.js";
import { documentSecurityHeaders } from "./http-headers.js";
import { loadLocalEnv } from "./load-env.js";
import { createLogger } from "./log.js";
import { messages } from "./messages.js";
import { openDatabase, applySchema, sqliteExecutor } from "./store/sqlite.js";
import { createSqlStore } from "./store/sql-store.js";

loadLocalEnv();

const port = Number(process.env.PORT ?? 8788);
const dataDir = resolve(".data");
mkdirSync(dataDir, { recursive: true });
const database = openDatabase(join(dataDir, "laundry.sqlite"));
applySchema(database);

let runtime: ReturnType<typeof createRuntime>;
try {
  runtime = createRuntime({
    store: createSqlStore(sqliteExecutor(database)),
    env: process.env,
    webhookUrl: process.env.WEBHOOK_URL,
    webhookSecret: process.env.WEBHOOK_SECRET,
    log: createLogger(process.env.WEBHOOK_SECRET, console.log, [process.env.WEBHOOK_URL]),
    waitUntil: (promise) => {
      promise.catch(() => undefined);
    },
  });
} catch (error) {
  console.error(error instanceof ConfigError ? error.message : "Invalid configuration.");
  process.exit(1);
}

const clientRoot = resolve("dist/client");

const contentTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webmanifest": "application/manifest+json",
};

class RequestTooLargeError extends Error {
  constructor() {
    super("too large");
    this.name = "RequestTooLargeError";
  }
}

function localRequestHost(rawHost: string | undefined): string {
  const fallback = `127.0.0.1:${port}`;
  if (!rawHost) return fallback;
  const host = rawHost.trim();
  try {
    const parsed = new URL(`http://${host}`);
    const name = parsed.hostname;
    if (name === "127.0.0.1" || name === "localhost" || name === "::1") return host;
  } catch {
    return fallback;
  }
  return fallback;
}

function writeDocumentHeaders(res: ServerResponse): void {
  for (const [name, value] of Object.entries(documentSecurityHeaders)) res.setHeader(name, value);
}

function safeFile(urlPath: string): string | null {
  let decoded = urlPath;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const relative = normalize(decoded).replace(/^([/\\])+/, "");
  const target = resolve(clientRoot, relative);
  if (target !== clientRoot && !target.startsWith(clientRoot + sep)) return null;
  return target;
}

function sendFile(res: ServerResponse, file: string): boolean {
  if (!existsSync(file) || !statSync(file).isFile()) return false;
  res.statusCode = 200;
  writeDocumentHeaders(res);
  res.setHeader("Content-Type", contentTypes[extname(file)] ?? "application/octet-stream");
  createReadStream(file).pipe(res);
  return true;
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_JSON_BODY_BYTES) {
      req.destroy();
      throw new RequestTooLargeError();
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

const server = createServer(async (req, res) => {
  try {
    const host = localRequestHost(req.headers.host);
    const url = new URL(req.url ?? "/", `http://${host}`);
    if (!url.pathname.startsWith("/api") && existsSync(clientRoot)) {
      const file = safeFile(url.pathname);
      if (file && sendFile(res, file)) return;
      const index = join(clientRoot, "index.html");
      if (sendFile(res, index)) return;
    }

    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (value == null) continue;
      if (Array.isArray(value)) for (const item of value) headers.append(key, item);
      else headers.set(key, value);
    }
    headers.delete("cf-connecting-ip");
    headers.set("x-real-ip", req.socket.remoteAddress ?? "unknown");
    const hasBody = req.method !== "GET" && req.method !== "HEAD";
    const request = new Request(url, {
      method: req.method,
      headers,
      body: hasBody ? new Uint8Array(await readBody(req)) : undefined,
    });
    const response = await runtime.app.fetch(request);
    res.statusCode = response.status;
    response.headers.forEach((value, key) => {
      if (key === "set-cookie") return;
      res.setHeader(key, value);
    });
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    const tooLarge = error instanceof RequestTooLargeError;
    res.statusCode = tooLarge ? 413 : 500;
    writeDocumentHeaders(res);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: tooLarge ? messages.tooLarge : messages.generic }));
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Laundry 101 listening on http://127.0.0.1:${port}`);
});
