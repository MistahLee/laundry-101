import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import type { SqlExecutor } from "./types.js";

export function openDatabase(filename: string): DatabaseSync {
  const db = new DatabaseSync(filename);
  if (filename !== ":memory:") db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA busy_timeout = 3000");
  return db;
}

export function applySchema(db: DatabaseSync): void {
  const sqlPath = join(dirname(fileURLToPath(import.meta.url)), "../../migrations/0001_init.sql");
  db.exec(readFileSync(sqlPath, "utf8"));
}

export function sqliteExecutor(db: DatabaseSync): SqlExecutor {
  return {
    async get<T>(sql: string, params: unknown[]) {
      const row = db.prepare(sql).get(...(params as never[])) as T | undefined;
      return row ?? null;
    },
    async all<T>(sql: string, params: unknown[]) {
      return db.prepare(sql).all(...(params as never[])) as T[];
    },
    async run(sql: string, params: unknown[]) {
      const result = db.prepare(sql).run(...(params as never[]));
      return { changes: Number(result.changes) };
    },
  };
}
