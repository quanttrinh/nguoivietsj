import { sql } from "drizzle-orm";
import { check, index, text } from "drizzle-orm/sqlite-core";

import type { Permission } from "~/features/auth/permissions";
import { createdAt, defineTable, json, updatedAt } from "~/platform/server/db/columns";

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

/** Changes to staff permissions. */
export const staffAuditLog = defineTable(
  "staff_audit_log",
  {
    id: text().primaryKey(),
    actorId: text().references(() => user.id, { onDelete: "set null" }),
    targetId: text().references(() => user.id, { onDelete: "set null" }),
    action: text({
      enum: ["staff_created", "staff_permissions_changed", "staff_removed"],
    }).notNull(),
    details: json<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("staff_audit_log_target").on(table.targetId, table.createdAt),
    index("staff_audit_log_created_at").on(table.createdAt),
    check(
      "staff_audit_log_action",
      sql`${table.action} IN ('staff_created', 'staff_permissions_changed', 'staff_removed')`,
    ),
  ],
);
