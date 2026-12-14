import { ConfigError } from "./config.js";
import { createRuntime } from "./deps.js";
import { createLogger } from "./log.js";
import { messages } from "./messages.js";
import { d1Executor, type D1Like } from "./store/d1.js";
import { createSqlStore } from "./store/sql-store.js";

export interface Env {
  DB?: D1Like;
  WEBHOOK_URL?: string;
  WEBHOOK_SECRET?: string;
  SESSION_DATES?: string;
  SESSION_TIMEZONE?: string;
  SESSION_START?: string;
  SESSION_END?: string;
  SESSION_INTERVAL_MINUTES?: string | number;
  QUICK_NAMES?: string;
  PUBLIC_BASE_URL?: string;
  HOST_NAME?: string;
  PLACE_NAME?: string;
  PLACE_DETAIL?: string;
}

type WaitContext = { waitUntil(promise: Promise<unknown>): void };

function envMap(env: Env) {
  return {
    SESSION_DATES: env.SESSION_DATES,
    SESSION_TIMEZONE: env.SESSION_TIMEZONE,
    SESSION_START: env.SESSION_START,
    SESSION_END: env.SESSION_END,
    SESSION_INTERVAL_MINUTES: env.SESSION_INTERVAL_MINUTES,
    QUICK_NAMES: env.QUICK_NAMES,
    PUBLIC_BASE_URL: env.PUBLIC_BASE_URL,
    HOST_NAME: env.HOST_NAME,
    PLACE_NAME: env.PLACE_NAME,
    PLACE_DETAIL: env.PLACE_DETAIL,
  };
}

const worker = {
  async fetch(request: Request, env: Env, ctx: WaitContext): Promise<Response> {
    const log = createLogger(env.WEBHOOK_SECRET, console.log, [env.WEBHOOK_URL]);
    try {
      if (!env.DB) {
        log("startup_error", { message: "database binding missing" });
        return Response.json({ error: messages.generic }, { status: 500 });
      }
      const { app } = createRuntime({
        store: createSqlStore(d1Executor(env.DB)),
        env: envMap(env),
        webhookUrl: env.WEBHOOK_URL,
        webhookSecret: env.WEBHOOK_SECRET,
        waitUntil: (promise) => ctx.waitUntil(promise),
        log,
      });
      return await app.fetch(request);
    } catch (error) {
      log("startup_error", { message: error instanceof ConfigError ? error.message : "startup failed" });
      return Response.json({ error: messages.generic }, { status: 500, headers: { "Cache-Control": "no-store" } });
    }
  },
};

export default worker;
