import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import { afterAll, beforeAll, expect, test } from "vitest";

import { registrations } from "~/features/events/server/db/registrations";
import { normalizeFullName } from "~/features/events/server/normalize";
import { searchRegistrations } from "~/features/events/server/registrations/store";

import { startSeededDatabase } from "../helpers/d1";
import { eventIdBySlug } from "../helpers/events";

let db: DrizzleD1Database;
let eventId: string;
let dispose: () => Promise<void>;

beforeAll(async () => {
  const database = await startSeededDatabase();
  ({ dispose } = database);
  db = drizzle(database.db);
  eventId = await eventIdBySlug(database.db, "test-event-2027");
  await db.insert(registrations).values({
    id: "duc",
    eventId,
    source: "staff",
    locale: "vi",
    fullName: "Nguyễn Văn Đức",
    nameNormalized: normalizeFullName("Nguyễn Văn Đức"),
    email: "vanduc@example.com",
    phone: "+15065550199",
    answers: {},
    amountDueMinor: 0,
    currency: "CAD",
  });
});

afterAll(() => dispose());

test.for([
  "Duc",
  "Đức",
  "duc nguyen",
  "NGUYEN VAN",
  "vanduc@example",
  "506-555-0199",
  "(506) 555-0199",
  "duc",
])("finds a person by %s", async (query) => {
  const page = await searchRegistrations(db, eventId, { query, limit: 5 });

  expect(page.rows.map(({ row }) => row.id)).toEqual(["duc"]);
});

test.for(["Duc Smith", "%", "_", "' OR 1=1 --", "555-0000"])(
  "finds nobody by %s",
  async (query) => {
    const page = await searchRegistrations(db, eventId, { query, limit: 5 });

    expect(page.rows).toEqual([]);
  },
);
