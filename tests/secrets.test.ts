import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contentSecurityPolicy } from "../src/http-headers.js";

const skipDirs = new Set(["node_modules", "dist", ".git", "coverage", ".data", ".wrangler"]);
const textNames = new Set(["_headers"]);
const textExt = new Set([".ts", ".tsx", ".html", ".css", ".txt", ".svg", ".md", ".toml", ".json", ".sql", ".example"]);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (skipDirs.has(name) || name === "package-lock.json") return [];
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    if (textNames.has(name) || textExt.has(name.slice(name.lastIndexOf(".")))) return [path];
    return [];
  });
}

function allowedHost(host: string): boolean {
  const name = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (name === "localhost" || name === "127.0.0.1" || name === "::1") return true;
  const suffixes = [
    "example",
    "example.com",
    "example.test",
    "workers.dev",
    "fonts.googleapis.com",
    "fonts.gstatic.com",
    "dash.cloudflare.com",
    "www.w3.org",
  ];
  return suffixes.some((suffix) => name === suffix || name.endsWith(`.${suffix}`));
}

function httpHosts(text: string): string[] {
  const hosts: string[] = [];
  for (const match of text.matchAll(/https?:\/\/[^\s"'`)<>]+/g)) {
    const raw = match[0].replace(/[.,;]+$/, "");
    if (raw.includes("${")) continue;
    try {
      const host = new URL(raw).hostname;
      if (host) hosts.push(host);
    } catch {
      // Skip template strings and other non-URLs.
    }
  }
  return hosts;
}

describe("secret handling", () => {
  it("keeps the webhook secret out of the browser source and the example env", () => {
    const source = files("web").map((file) => readFileSync(file, "utf8")).join("\n");
    expect(source).not.toContain("WEBHOOK_SECRET");
    expect(source).not.toContain("WEBHOOK_URL");
    const copy = files("web/src")
      .filter((file) => file.endsWith(".tsx"))
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    expect(copy).not.toMatch(/\bfamily\b/i);
    expect(copy).not.toMatch(/pod/i);
    expect(copy).toContain("Which household member are you?");
    expect(readFileSync("src/config.ts", "utf8")).toContain('DEFAULT_PLACE_NAME = "the household"');

    const example = readFileSync(".env.example", "utf8");
    expect(example).toContain("WEBHOOK_SECRET=");
    expect(example).not.toMatch(/WEBHOOK_SECRET=\S+/);
    expect(example).toMatch(/WEBHOOK_URL=https:\/\/example\.com\//);

    const toml = readFileSync("wrangler.toml", "utf8");
    const active = toml
      .split("\n")
      .filter((line) => !line.trim().startsWith("#"))
      .join("\n");
    expect(active).not.toMatch(/WEBHOOK_URL\s*=/);
    expect(active).not.toMatch(/WEBHOOK_SECRET\s*=/);
    expect(active).not.toContain("custom_domain");
    expect(active).toContain('database_id = "00000000-0000-0000-0000-000000000000"');

    const script = readFileSync("scripts/webhook-test.ts", "utf8");
    expect(script).not.toMatch(/console\.(log|error|info|debug)\(\s*(secret|process\.env\.WEBHOOK_SECRET)/);

    const headers = readFileSync("web/public/_headers", "utf8");
    expect(headers).toContain(contentSecurityPolicy);
    expect(headers).toContain("Referrer-Policy: no-referrer");
  });

  it("allows only placeholder and vendor hosts in tracked text", () => {
    const offenders: string[] = [];
    for (const file of files(".")) {
      const text = readFileSync(file, "utf8");
      for (const host of httpHosts(text)) {
        if (!allowedHost(host)) offenders.push(`${file} ${host}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("keeps the webhook out of the production client bundle", () => {
    execFileSync("npx", ["vite", "build"], { stdio: "pipe" });
    const bundled = files("dist/client")
      .filter((file) => /\.(js|html|css|svg|txt)$/.test(file) || file.endsWith("_headers"))
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    expect(bundled).not.toContain("WEBHOOK_SECRET");
    expect(bundled).not.toContain("WEBHOOK_URL");
    expect(bundled).not.toContain("Bearer");
    for (const host of httpHosts(bundled)) expect(allowedHost(host), host).toBe(true);
  }, 60_000);
});
