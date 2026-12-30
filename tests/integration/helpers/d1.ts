import { Miniflare } from "miniflare";

import { seedEventSql, seedUsersSql } from "~/platform/jobs/backfills/seed";

type D1 = Awaited<ReturnType<Miniflare["getD1Database"]>>;

/** Import the SQL so Vitest's dependency graph includes migrations. */
export const EVENT_MIGRATIONS = import.meta.glob<string>(
  "../../../drizzle/events/*/migration.sql",
  {
    query: "?raw",
    import: "default",
    eager: true,
  },
);

const MAIN_MIGRATIONS = import.meta.glob<string>("../../../drizzle/main/*/migration.sql", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** Split a generated SQL script into statements without breaking quoted text. */
export function splitStatements(sql: string): string[] {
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

export async function applyMigrations(db: D1, migrations: Record<string, string>): Promise<void> {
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

export async function runScript(db: D1, sql: string): Promise<void> {
  await db.batch(splitStatements(sql).map((statement) => db.prepare(statement)));
}

export async function seedDatabase(main: D1, events: D1): Promise<void> {
  await runScript(main, await seedUsersSql());
  await runScript(events, seedEventSql().sql);
}

export interface TestDatabase {
  main: D1;
  events: D1;
  dispose: () => Promise<void>;
}

export async function startDatabase(): Promise<TestDatabase> {
  const mf = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    compatibilityDate: "2026-08-06",
    d1Databases: { DB: "main", EVENT_ENGINE_DB: "events" },
  });

  const main = await mf.getD1Database("DB");
  const events = await mf.getD1Database("EVENT_ENGINE_DB");

  await applyMigrations(main, MAIN_MIGRATIONS);
  await applyMigrations(events, EVENT_MIGRATIONS);
  await seedDatabase(main, events);

  return { main, events, dispose: () => mf.dispose() };
}

/** Start the new single database, without seed data. */
export async function startMainDatabase(): Promise<{ db: D1; dispose: () => Promise<void> }> {
  const mf = new Miniflare({
    modules: true,
    script: "export default {}",
    compatibilityDate: "2026-08-06",
    d1Databases: ["DB"],
  });
  const db = await mf.getD1Database("DB");
  await applyMigrations(db, MAIN_MIGRATIONS);

  return { db, dispose: () => mf.dispose() };
}
