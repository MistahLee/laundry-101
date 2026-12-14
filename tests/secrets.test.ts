import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return [path];
  });
}

describe("secret handling", () => {
  it("keeps the webhook secret out of the browser source and the example env", () => {
    const source = files("web").map((file) => readFileSync(file, "utf8")).join("\n");
    expect(source).not.toContain("WEBHOOK_SECRET");
    expect(source).not.toContain("WEBHOOK_URL");
    expect(source).not.toContain("api2.cursor.sh");
    const copy = files("web/src")
      .filter((file) => file.endsWith(".tsx"))
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    expect(copy).not.toMatch(/\bfamily\b/i);
    expect(copy).not.toMatch(/pod/i);
    expect(copy).toContain("Macdonald household");

    const example = readFileSync(".env.example", "utf8");
    expect(example).toContain("WEBHOOK_SECRET=");
    expect(example).not.toMatch(/WEBHOOK_SECRET=\S+/);
    const toml = readFileSync("wrangler.toml", "utf8");
    expect(toml).toContain("WEBHOOK_URL");
    expect(toml).not.toMatch(/WEBHOOK_SECRET\s*=/);
    const script = readFileSync("scripts/webhook-test.ts", "utf8");
    expect(script).not.toMatch(/console\.(log|error|info|debug)\(\s*(secret|process\.env\.WEBHOOK_SECRET)/);
  });

  it("keeps the webhook out of the production client bundle", () => {
    execFileSync("npx", ["vite", "build"], { stdio: "pipe" });
    const bundled = files("dist/client").map((file) => readFileSync(file, "utf8")).join("\n");
    expect(bundled).not.toContain("WEBHOOK_SECRET");
    expect(bundled).not.toContain("WEBHOOK_URL");
    expect(bundled).not.toContain("api2.cursor.sh");
    expect(bundled).not.toContain("Bearer");
  }, 60_000);
});
