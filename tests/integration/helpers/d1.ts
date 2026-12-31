import { Miniflare } from "miniflare";
import { onTestFinished } from "vitest";

import { seedEventSql, seedUsersSql } from "~/jobs/backfills/seed";

export type D1 = Awaited<ReturnType<Miniflare["getD1Database"]>>;

/** Import the SQL so Vitest's dependency graph includes migrations. */
const MIGRATIONS = import.meta.glob<string>("../../../drizzle/main/*/migration.sql", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** Split a generated SQL script into statements without breaking quoted text. */
function splitStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = "";
  let quoted = false;

  for (const char of sql) {
    current += char;

    if (char === "'") {
      quoted = !quoted;
    } else if (char === ";" && !quoted) {
      statements.push(current.trim());
      current = "";
    }
  }

  if (current.trim().length > 0) {
    statements.push(current.trim());
  }

  return statements.filter((statement) => statement.length > 0);
}

async function applyMigrations(db: D1, migrations: Record<string, string>): Promise<void> {
  const scripts = Object.keys(migrations)
    .toSorted()
    .map((path) => migrations[path] ?? "");

  for (const sql of scripts) {
    for (const statement of sql.split("--> statement-breakpoint")) {
      const trimmed = statement.trim();

      if (trimmed.length > 0) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- migrations must run in order.
        await db.prepare(trimmed).run();
      }
    }
  }
}

async function runScript(db: D1, sql: string): Promise<void> {
  await db.batch(splitStatements(sql).map((statement) => db.prepare(statement)));
}

/** Start an empty database with every migration applied. */
export async function startDatabase(): Promise<{ db: D1; dispose: () => Promise<void> }> {
  const mf = new Miniflare({
    workers: [
      {
        config: {
          name: "test",
          compatibilityDate: "2026-10-01",
          manifest: {
            mainModule: "worker.mjs",
            modulesRoot: "/",
            modules: { "worker.mjs": { type: "esm", contents: "export default {}" } },
          },
          env: { DB: { type: "d1", id: "test" } },
        },
      },
    ],
  });
  const db = await mf.getD1Database("DB");
  await applyMigrations(db, MIGRATIONS);

  return { db, dispose: () => mf.dispose() };
}

/** Start a database with the same data as `manage.ts seed`. */
export async function startSeededDatabase(): ReturnType<typeof startDatabase> {
  const database = await startDatabase();
  await runScript(database.db, await seedUsersSql());
  await runScript(database.db, seedEventSql().sql);

  return database;
}

/** Make the database refuse a kind of write, such as "INSERT ON payments", until the test ends. */
export async function refuseWrites(db: D1, write: string): Promise<void> {
  await db
    .prepare(
      `CREATE TRIGGER refuse_writes BEFORE ${write} BEGIN SELECT RAISE(ABORT, 'refused by the test'); END`,
    )
    .run();
  onTestFinished(async () => {
    await db.prepare("DROP TRIGGER refuse_writes").run();
  });
}
