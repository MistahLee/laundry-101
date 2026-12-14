import { createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { ConfigError } from "./config.js";
import { createRuntime } from "./deps.js";
import { loadLocalEnv } from "./load-env.js";
import { createLogger } from "./log.js";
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
    log: createLogger(process.env.WEBHOOK_SECRET),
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
  ".webmanifest": "application/manifest+json",
};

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
  res.setHeader("Content-Type", contentTypes[extname(file)] ?? "application/octet-stream");
  createReadStream(file).pipe(res);
  return true;
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks);
}

const server = createServer(async (req, res) => {
  try {
    const host = req.headers.host ?? "127.0.0.1";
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
  } catch {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "Something went wrong. Please try again." }));
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Laundry 101 listening on http://127.0.0.1:${port}`);
});
