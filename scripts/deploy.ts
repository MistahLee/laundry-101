import { existsSync } from "node:fs";

if (!existsSync("wrangler.local.toml")) {
  console.error(
    "wrangler.local.toml is missing. Copy wrangler.toml to wrangler.local.toml, then set the D1 database id, household names, and public URL there. Set WEBHOOK_URL and WEBHOOK_SECRET with `wrangler secret put`. See the README.",
  );
  process.exit(1);
}
