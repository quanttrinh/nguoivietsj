import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { TABLES } from "~/platform/jobs/backfills/check/schema-tables";

import {
  COLUMNS_SQL,
  compareColumns,
  expectedColumns,
  parseColumns,
} from "../../src/platform/server/db/schema-parity";
import { startSeededDatabase, type D1 } from "./helpers/d1";

let db: D1;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ db, dispose } = await startSeededDatabase());
});

afterAll(async () => {
  await dispose();
});

async function columns(): Promise<Map<string, Set<string>>> {
  const result = await db.prepare(COLUMNS_SQL).all();

  return parseColumns(result.results);
}

describe("database migrations", () => {
  test("the schema matches the Drizzle definitions", async () => {
    expect(compareColumns(expectedColumns(TABLES), await columns())).toEqual([]);
  });
});

describe("seed data", () => {
  test("seeds the local staff accounts", async () => {
    const row = await db.prepare("SELECT COUNT(*) AS count FROM user").first<{ count: number }>();

    expect(row?.count).toBe(2);
  });

  test("seeds events, registrations, and ticket stats", async () => {
    const eventRow = await db
      .prepare("SELECT COUNT(*) AS count FROM events")
      .first<{ count: number }>();
    const registrationRow = await db
      .prepare("SELECT COUNT(*) AS count FROM registrations")
      .first<{ count: number }>();
    const ticketRow = await db
      .prepare("SELECT COUNT(*) AS count FROM registration_tickets")
      .first<{ count: number }>();

    expect(eventRow?.count).toBeGreaterThan(0);
    expect(registrationRow?.count).toBeGreaterThan(0);
    expect(ticketRow?.count).toBeGreaterThan(0);
  });
});
