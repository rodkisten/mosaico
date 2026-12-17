/// <reference types="node" />

import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

type Value = string | number | null;

export function createDatabase() {
  const sqlite = new DatabaseSync(":memory:");

  sqlite.exec("PRAGMA foreign_keys=ON");

  const migrations = new URL("../migrations/", import.meta.url);

  for (const name of readdirSync(migrations).sort()) {
    if (name.endsWith(".sql")) {
      sqlite.exec(readFileSync(new URL(name, migrations), "utf8"));
    }
  }

  function prepare(sql: string, values: Value[] = []) {
    function execute() {
      const statement = sqlite.prepare(sql);

      if (statement.columns().length > 0) {
        const results = statement.all(...values);
        return {
          success: true,
          results,
          meta: { changes: results.length },
        };
      }

      const result = statement.run(...values);

      return {
        success: true,
        results: [],
        meta: { changes: Number(result.changes) },
      };
    }

    return {
      bind: (...args: Value[]) => prepare(sql, args),
      execute,
      run: async () => execute(),
      all: async () => execute(),
      first: async () => sqlite.prepare(sql).get(...values) ?? null,
    };
  }

  const database = {
    prepare,
    async batch(statements: ReturnType<typeof prepare>[]) {
      sqlite.exec("BEGIN");

      try {
        const results = statements.map((s) => s.execute());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  } as unknown as D1Database;

  return { sqlite, database };
}
