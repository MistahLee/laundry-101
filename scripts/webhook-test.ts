import { createLogger } from "../src/log.js";
import { loadLocalEnv } from "../src/load-env.js";
import { runWebhookTest } from "../src/webhook.js";

loadLocalEnv();

const secret = process.env.WEBHOOK_SECRET;
const result = await runWebhookTest({
  env: process.env,
  log: createLogger(secret),
});

if (!result.ok) {
  if (result.error === "missing env") {
    console.error("Set WEBHOOK_URL and WEBHOOK_SECRET in the environment or .dev.vars.");
  } else {
    console.error(`Webhook test failed${result.status ? ` (HTTP ${result.status})` : ""}.`);
  }
  process.exit(1);
}

console.log(`Webhook test sent (HTTP ${result.status}).`);
