// @boundary server
import { sql } from "drizzle-orm";
import { check, text } from "drizzle-orm/sqlite-core";

import { createdAt, defineTable, updatedAt } from "./columns";

/** Staff accounts. */
export const user = defineTable(
  "user",
  {
    id: text().primaryKey(),
    name: text().notNull(),
    /** Lowercase. */
    email: text().notNull().unique(),
    role: text({ enum: ["user", "admin", "event_staff", "event_checkin"] })
      .notNull()
      .default("user"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check("user_email", sql`${table.email} = lower(${table.email})`),
    check("user_role", sql`${table.role} IN ('user', 'admin', 'event_staff', 'event_checkin')`),
  ],
);
