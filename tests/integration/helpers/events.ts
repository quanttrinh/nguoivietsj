import { expect } from "vitest";

import type { D1 } from "./d1";

/** Look up a seeded event id by slug, failing when the event is missing. */
export async function eventIdBySlug(db: D1, slug: string): Promise<string> {
  const row = await db
    .prepare("SELECT event_id AS id FROM event_slugs WHERE slug = ?")
    .bind(slug)
    .first<{ id: string }>();
  expect.assert(row !== null, `expected seeded event ${slug}`);

  return row.id;
}
