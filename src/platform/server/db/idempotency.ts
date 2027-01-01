import { index, integer, text } from "drizzle-orm/sqlite-core";

import { createdAt, defineTable, instant } from "~/platform/server/db/columns";

/** Stored responses for retried requests that carry an `Idempotency-Key` header. */
export const idempotencyKeys = defineTable(
  "idempotency_keys",
  {
    scopeKey: text().primaryKey(),
    requestHash: text().notNull(),
    /** HTTP status once finished; null while the original request is still in flight. */
    status: integer(),
    responseBody: text(),
    createdAt: createdAt(),
    expiresAt: instant().notNull(),
  },
  (table) => [index("idempotency_keys_expires").on(table.expiresAt)],
);
