import { sql } from "drizzle-orm";
import { check, text } from "drizzle-orm/sqlite-core";

import type { Permission } from "~/features/auth/permissions";
import { createdAt, defineTable, updatedAt } from "~/platform/server/db/columns";

/** Staff accounts. */
export const user = defineTable(
  "user",
  {
    id: text().primaryKey(),
    name: text().notNull(),
    /** Lowercase. */
    email: text().notNull().unique(),
    permissions: text({ mode: "json" }).$type<Permission[]>().notNull().default([]),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [check("user_email", sql`${table.email} = lower(${table.email})`)],
);
