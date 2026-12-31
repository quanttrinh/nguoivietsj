import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { startSeededDatabase, type D1 } from "./helpers/d1";

let db: D1;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ db, dispose } = await startSeededDatabase());
});

afterAll(async () => {
  await dispose();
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
