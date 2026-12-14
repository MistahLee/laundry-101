import type { SqlExecutor } from "./types.js";

type D1Statement = {
  bind(...params: unknown[]): {
    first<T>(): Promise<T | null>;
    all<T>(): Promise<{ results?: T[] }>;
    run(): Promise<{ meta?: { changes?: number } }>;
  };
};

export type D1Like = {
  prepare(sql: string): D1Statement;
};

export function d1Executor(db: D1Like): SqlExecutor {
  return {
    async get<T>(sql: string, params: unknown[]) {
      return db.prepare(sql).bind(...params).first<T>();
    },
    async all<T>(sql: string, params: unknown[]) {
      const result = await db.prepare(sql).bind(...params).all<T>();
      return result.results ?? [];
    },
    async run(sql: string, params: unknown[]) {
      const result = await db.prepare(sql).bind(...params).run();
      return { changes: result.meta?.changes ?? 0 };
    },
  };
}
